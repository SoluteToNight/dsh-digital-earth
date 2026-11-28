/**
 * v1.8 camera late-subscribe (S1-0 regression, fix F3).
 *
 * The camera seam has two independent "not yet" windows:
 *   1. the surface is not registered — a child overlay's effect runs before the
 *      panel's own registration effect, so `onCameraChange` is called first;
 *   2. the surface is registered but Cesium has not booted — `viewerRef.current`
 *      is assigned only after `await loadCesium()` / `loadCesiumStyle()`.
 *
 * Before the fix both windows dropped the subscription silently: the bridge only
 * attached `record.onCameraMove` for the first subscription (and never retried),
 * and the adapter returned an empty disposer when `camera.moveEnd` was absent.
 * These tests pin the repaired contract: park → adopt on registration, wait on
 * the panel's `subscribeViewerReady` signal → attach exactly one moveEnd listener.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const { createExtensionBridge } = await import('../src/client/scene/extension-bridge.js')
const { createExtensionRegistry } = await import('../src/client/scene/extension-registry.js')
const { announceViewerReady, buildSurfaceDeps, onViewerReady } = await import('../src/client/scene/surface-extension.js')
const { makeSurfaceRecord, makeManualScheduler } = await import('./helpers/extension-surface-fixture.mjs')
const { readRepoFile } = await import('./helpers/source.mjs')

const ANCHOR = Object.freeze([116.3913, 39.9075, 50])
const POSE = Object.freeze({ headingDeg: 90, pitchDeg: -45, rangeM: 1000, targetOffsetEnu: [0, 0, 0], fovDeg: 60 })

function makeHarness() {
  const scheduler = makeManualScheduler()
  const bridge = createExtensionBridge({ registry: createExtensionRegistry(), raf: scheduler.raf, caf: scheduler.caf })
  return { bridge, scheduler }
}

/** A Cesium-camera stand-in: counts `moveEnd` listeners and can emit a move. */
function makeMoveEnd() {
  const listeners = new Set()
  return {
    listeners,
    addEventListener(callback) {
      listeners.add(callback)
    },
    removeEventListener(callback) {
      listeners.delete(callback)
    },
    emit() {
      for (const callback of [...listeners]) callback()
    },
  }
}

// ---------------------------------------------------------------------------
// C1: subscribe before register (child effect before the panel's effect)
// ---------------------------------------------------------------------------

test('C1：先订阅后注册——注册时补挂，emit + flush 恰好回调一次；退订后再注册不回调', () => {
  const { bridge, scheduler } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'late-surface' })
  const seen = []
  const off = bridge.onCameraChange('late-surface', [1, 2, 3], (pose) => seen.push(pose))
  assert.equal(typeof off, 'function', '未注册时也必须返回可调用的退订器')
  assert.equal(record.calls.onCameraMove.length, 0, 'surface 未注册时不得挂载任何底层监听')
  assert.equal(bridge.getCameraPose('late-surface', [0, 0, 0]), null)

  const dispose = bridge.registerSurface(record)
  assert.equal(record.calls.onCameraMove.length, 1, '注册成功后必须补挂早到的订阅')

  record.emitCameraMove()
  assert.equal(scheduler.flush(), 1, '一次移动合并出一帧')
  assert.equal(seen.length, 1, '早到订阅必须收到注册后的相机移动')
  assert.deepEqual(seen[0], record.pose)
  assert.deepEqual(record.calls.readPose, [[1, 2, 3]], '每个订阅仍用自己的 anchor 读姿态')

  // A subscriber that arrives after registration joins the same listener.
  const second = []
  const offSecond = bridge.onCameraChange('late-surface', [4, 5, 6], (pose) => second.push(pose))
  assert.equal(record.calls.onCameraMove.length, 1, '两个订阅仍只挂一个底层相机监听')
  record.emitCameraMove()
  scheduler.flush()
  assert.equal(seen.length, 2)
  assert.equal(second.length, 1)
  assert.deepEqual(record.calls.readPose.slice(-2), [[1, 2, 3], [4, 5, 6]])

  off()
  assert.equal(record.cameraListenerCount(), 1, '仍有订阅时保留底层监听')
  offSecond()
  assert.equal(record.cameraListenerCount(), 0, '最后一个退订释放底层监听')
  dispose()

  // Re-registering the same id must not resurrect the disposed subscriptions.
  const again = makeSurfaceRecord({ surfaceId: 'late-surface' })
  bridge.registerSurface(again)
  assert.equal(again.calls.onCameraMove.length, 0, '已退订的订阅不得在重新注册时复活')
  again.emitCameraMove()
  scheduler.flush()
  assert.equal(seen.length, 2, '退订后再注册不回调')
  assert.equal(second.length, 1)
})

test('C1b：pending 订阅在注册前退订即被丢弃；sessionId token 的 pending 注册时并入', () => {
  const { bridge, scheduler } = makeHarness()
  const dropped = []
  const off = bridge.onCameraChange('not-yet', [0, 0, 0], (pose) => dropped.push(pose))
  off()
  const record = makeSurfaceRecord({ surfaceId: 'not-yet' })
  bridge.registerSurface(record)
  assert.equal(record.calls.onCameraMove.length, 0, '退订过的 pending 订阅不得补挂')
  record.emitCameraMove()
  scheduler.flush()
  assert.equal(dropped.length, 0)

  const bySession = makeSurfaceRecord({ surfaceId: 'sess-surface', sessionId: 'sess-token' })
  const seen = []
  bridge.onCameraChange('sess-token', [9, 9, 9], (pose) => seen.push(pose))
  bridge.registerSurface(bySession)
  assert.equal(bySession.calls.onCameraMove.length, 1, 'sessionId token 的 pending 订阅也必须并入')
  bySession.emitCameraMove()
  scheduler.flush()
  assert.equal(seen.length, 1)
  assert.deepEqual(bySession.calls.readPose, [[9, 9, 9]])
})

// ---------------------------------------------------------------------------
// C2: registered, but the viewer is still booting
// ---------------------------------------------------------------------------

test('C2：注册后 viewer boot 前订阅——boot 前 0 个 moveEnd 监听，boot 后 1 个且回调一次', () => {
  const { bridge, scheduler } = makeHarness()
  const moveEnd = makeMoveEnd()
  const viewer = { camera: { moveEnd } }
  let booted = false
  const waiters = new Set()
  const deps = buildSurfaceDeps({
    sessionId: 'boot-session',
    getCesium: () => null,
    getViewer: () => (booted ? viewer : null),
    getLayers: () => [],
    getSelection: () => null,
    flyToLayer: () => null,
    flyToView: () => null,
    setLayerVisible: () => null,
    loadTileset: () => null,
    subscribeViewerReady: (callback) => {
      if (booted) {
        callback()
        return () => {}
      }
      waiters.add(callback)
      return () => waiters.delete(callback)
    },
  })
  const record = makeSurfaceRecord({ surfaceId: 'boot-surface', onCameraMove: (callback) => deps.onCameraMove(callback) })
  const dispose = bridge.registerSurface(record)

  const seen = []
  const off = bridge.onCameraChange('boot-surface', ANCHOR, (pose) => seen.push(pose))
  assert.equal(moveEnd.listeners.size, 0, 'boot 前不得有 moveEnd 监听')
  assert.equal(waiters.size, 1, '必须等待 viewer-ready 信号，而不是轮询')

  booted = true
  for (const callback of [...waiters]) callback()
  waiters.clear()
  assert.equal(moveEnd.listeners.size, 1, 'boot 后必须补挂唯一一个 moveEnd 监听')

  moveEnd.emit()
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 1, 'boot 后第一次移动必须送达订阅')
  assert.deepEqual(seen[0], record.pose)
  assert.deepEqual(record.calls.readPose, [ANCHOR])

  // Second subscription reuses the listener already attached at boot.
  const second = []
  bridge.onCameraChange('boot-surface', [1, 1, 1], (pose) => second.push(pose))
  assert.equal(moveEnd.listeners.size, 1, '两个订阅仍只挂一个 moveEnd 监听')
  moveEnd.emit()
  scheduler.flush()
  assert.equal(seen.length, 2)
  assert.equal(second.length, 1)

  off()
  assert.equal(moveEnd.listeners.size, 1, '仍有订阅时保留 moveEnd 监听')
  dispose()
  assert.equal(moveEnd.listeners.size, 0, 'surface 销毁必须移除 moveEnd 监听')
  assert.equal(scheduler.pendingCount(), 0, '销毁时必须取消已排队的帧')
})

// ---------------------------------------------------------------------------
// C3: control — subscribing after boot attaches immediately
// ---------------------------------------------------------------------------

test('C3 对照：boot 后订阅立即挂载 moveEnd，且不注册 viewer-ready 等待者', () => {
  const moveEnd = makeMoveEnd()
  let readyCalls = 0
  const deps = buildSurfaceDeps({
    getViewer: () => ({ camera: { moveEnd } }),
    getLayers: () => [],
    getSelection: () => null,
    subscribeViewerReady: () => {
      readyCalls += 1
      return () => {}
    },
  })
  let moves = 0
  const off = deps.onCameraMove(() => {
    moves += 1
  })
  assert.equal(moveEnd.listeners.size, 1, 'viewer 已就绪时订阅必须同步挂载')
  assert.equal(readyCalls, 0, '已就绪时不得再注册等待者')
  moveEnd.emit()
  assert.equal(moves, 1)
  off()
  assert.equal(moveEnd.listeners.size, 0, '退订必须移除同一个分发器')

  // A non-function callback is ignored without touching the event.
  assert.equal(typeof deps.onCameraMove(null), 'function')
  assert.equal(moveEnd.listeners.size, 0)
})

// ---------------------------------------------------------------------------
// C4 / C5: a live subscription survives its surface being rebound
// ---------------------------------------------------------------------------

test('C4：dispose 后同 surfaceId 重注册——活相机订阅迁入新 record，只挂一个监听且只回调一次', () => {
  const { bridge, scheduler } = makeHarness()
  const first = makeSurfaceRecord({ surfaceId: 'rebind' })
  const disposeFirst = bridge.registerSurface(first)
  const seen = []
  bridge.onCameraChange('rebind', [7, 8, 9], (pose) => seen.push(pose))
  first.emitCameraMove()
  scheduler.flush()
  assert.equal(seen.length, 1)
  assert.equal(first.calls.readPose.length, 1)

  disposeFirst()
  assert.equal(first.cameraListenerCount(), 0, '旧 record 必须释放底层监听')

  const second = makeSurfaceRecord({ surfaceId: 'rebind', pose: { ...first.pose, headingDeg: 45 } })
  bridge.registerSurface(second)
  assert.equal(second.calls.onCameraMove.length, 1, '重注册必须为新 record 重建唯一的底层监听')
  assert.equal(first.cameraListenerCount(), 0, '旧 record 不得复活监听')
  assert.equal(second.cameraSubs.size, 1, '活订阅必须迁移到新 record')

  second.emitCameraMove()
  assert.equal(scheduler.flush(), 1, '一次移动只合成一帧（不得翻倍）')
  assert.equal(seen.length, 2, '迁移后的订阅继续收到相机移动')
  assert.deepEqual(seen[1], second.pose)
  assert.deepEqual(second.calls.readPose, [[7, 8, 9]], '迁移保留订阅方自己的 anchor')
})

test('C5：较新 surface 销毁时同 session 的活订阅立即移交给仍在册的旧 surface', () => {
  const { bridge, scheduler } = makeHarness()
  const older = makeSurfaceRecord({ surfaceId: 'older', sessionId: 'sess' })
  const newer = makeSurfaceRecord({ surfaceId: 'newer', sessionId: 'sess' })
  bridge.registerSurface(older)
  const disposeNewer = bridge.registerSurface(newer)
  const seen = []
  bridge.onCameraChange('sess', [1, 2, 3], (pose) => seen.push(pose))
  assert.equal(newer.cameraListenerCount(), 1, 'sessionId token 解析到最新 surface')
  assert.equal(older.cameraListenerCount(), 0)

  disposeNewer()
  assert.equal(newer.cameraListenerCount(), 0, '销毁的 record 必须释放底层监听')
  assert.equal(older.cameraListenerCount(), 1, '同 session 的活订阅必须立即改挂到仍在册的 surface')

  older.emitCameraMove()
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 1)
  assert.deepEqual(seen[0], older.pose)
})

// ---------------------------------------------------------------------------
// The real Stage 3 path: subscribe (child effect) → register → boot
// ---------------------------------------------------------------------------

test('组合时序：先订阅、再注册、最后 boot——全链路仍能收到相机移动', () => {
  const { bridge, scheduler } = makeHarness()
  const moveEnd = makeMoveEnd()
  const viewer = { camera: { moveEnd } }
  let booted = false
  const waiters = new Set()
  const deps = buildSurfaceDeps({
    getViewer: () => (booted ? viewer : null),
    getLayers: () => [],
    getSelection: () => null,
    subscribeViewerReady: (callback) => {
      if (booted) {
        callback()
        return () => {}
      }
      waiters.add(callback)
      return () => waiters.delete(callback)
    },
  })
  const record = makeSurfaceRecord({
    surfaceId: 'stage3-surface',
    pose: POSE,
    onCameraMove: (callback) => deps.onCameraMove(callback),
  })

  const seen = []
  bridge.onCameraChange('stage3-surface', ANCHOR, (pose) => seen.push(pose))
  assert.equal(moveEnd.listeners.size, 0)

  bridge.registerSurface(record)
  assert.equal(waiters.size, 1, '注册后进入等待 viewer-ready 的窗口')

  booted = true
  for (const callback of [...waiters]) callback()
  waiters.clear()
  assert.equal(moveEnd.listeners.size, 1, 'boot 后补挂 moveEnd 监听')

  moveEnd.emit()
  scheduler.flush()
  assert.deepEqual(seen, [POSE], '订阅必须在 boot 之后收到相机姿态')
  assert.deepEqual(record.calls.readPose, [ANCHOR], '读姿态仍使用订阅方自己的 anchor')
})

// ---------------------------------------------------------------------------
// Structural wiring: the panel supplies the readiness signal
// ---------------------------------------------------------------------------

test('接线：ViewerSurface 注入 subscribeViewerReady，并在 viewer 赋值后通知等待者', () => {
  const viewerSource = readRepoFile('src/client/viewer/ViewerSurface.js')
  assert.match(
    viewerSource,
    /import \{ announceViewerReady, onViewerReady \} from '\.\.\/scene\/surface-extension\.js'/,
    '必须从适配层导入就绪信号',
  )

  const hookAt = viewerSource.indexOf('const surfaceId = useViewerSurfaceExtension({')
  assert.ok(hookAt > 0, '缺少 useViewerSurfaceExtension 调用')
  assert.ok(
    viewerSource.indexOf('subscribeViewerReady: (callback) => onViewerReady(viewerRef, callback),', hookAt) > hookAt,
    'subscribeViewerReady 必须作为 handle 注入 useViewerSurfaceExtension',
  )

  const bootAt = viewerSource.indexOf('viewerRef.current = viewer')
  const notifyAt = viewerSource.indexOf('announceViewerReady(viewerRef, viewer)', bootAt)
  assert.ok(bootAt > 0, '缺少 viewerRef.current = viewer')
  assert.ok(notifyAt > bootAt, '通知等待者必须发生在 viewer 赋值之后')

  // The adapter waits on the signal instead of polling.
  const adapter = readRepoFile('src/client/scene/surface-extension.js')
  assert.match(adapter, /export function onViewerReady\(viewerRef, callback\)/)
  assert.match(adapter, /export function announceViewerReady\(viewerRef, viewer\)/)
  assert.match(adapter, /subscribeViewerReady/)
  assert.doesNotMatch(adapter, /setInterval|setTimeout/, '适配层不得用轮询兜底')

  // The bridge parks late subscriptions instead of gating on the first one.
  const bridge = readRepoFile('src/client/scene/extension-bridge.js')
  assert.match(bridge, /pendingCameraSubs/)
  assert.doesNotMatch(bridge, /cameraSubs\.size === 1/, '不得再以首个订阅门控底层监听')
})

test('onViewerReady：未就绪时排队并可注销，就绪后立即回调；announce 只通知一次', () => {
  const viewerRef = { current: null }
  const seen = []
  const off = onViewerReady(viewerRef, (viewer) => seen.push(viewer))
  assert.equal(typeof off, 'function')
  assert.deepEqual(seen, [], 'viewer 未就绪时必须排队而不是丢弃')

  const viewer = { camera: {} }
  viewerRef.current = viewer
  announceViewerReady(viewerRef, viewer)
  assert.deepEqual(seen, [viewer])
  announceViewerReady(viewerRef, viewer)
  assert.equal(seen.length, 1, 'announce 只能通知一次')

  // Already booted: immediate callback and a safe no-op disposer.
  let immediate = 0
  const late = onViewerReady(viewerRef, () => {
    immediate += 1
  })
  assert.equal(immediate, 1, 'viewer 已就绪时必须立即回调')
  assert.doesNotThrow(late)

  // A waiter disposed before boot never runs.
  const cancelled = []
  const pendingRef = { current: null }
  onViewerReady(pendingRef, () => cancelled.push(1))()
  announceViewerReady(pendingRef, viewer)
  assert.deepEqual(cancelled, [], '注销过的等待者不得在 boot 时回调')

  assert.equal(typeof onViewerReady(viewerRef, null), 'function', '非法 listener 仍返回可调用退订器')
})
