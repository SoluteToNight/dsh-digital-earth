/**
 * v1.8 extension bridge (Stage 1 / S1-T4).
 *
 * The bridge is the client-side Cordis service a downstream plugin receives:
 * UI contributions (overlays / tools sections) plus a surface registry that
 * forwards camera, selection and layer calls to the mounted ViewerSurface.
 * These tests execute the modules with the local React stub; every test builds
 * a fresh registry + bridge so instances stay isolated.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import ReactStub from './helpers/react-stub.mjs'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const {
  createExtensionRegistry,
  defaultExtensionRegistry,
  useRegisteredOverlays,
  useRegisteredToolsSections,
} = await import('../src/client/scene/extension-registry.js')
const {
  createExtensionBridge,
  defaultExtensionBridge,
  digitalEarthClientApi,
  useSurfaceExtensionBinding,
} = await import('../src/client/scene/extension-bridge.js')
const { makeSurfaceRecord, makeManualScheduler, makeFakeInterval } = await import(
  './helpers/extension-surface-fixture.mjs'
)

const component = () => null

const makeHarness = ({ pollMs = 200, now } = {}) => {
  const registry = createExtensionRegistry()
  const scheduler = makeManualScheduler()
  const intervals = makeFakeInterval()
  const bridge = createExtensionBridge({
    registry,
    raf: scheduler.raf,
    caf: scheduler.caf,
    setIntervalFn: intervals.setIntervalFn,
    clearIntervalFn: intervals.clearIntervalFn,
    pollMs,
    now,
  })
  return { registry, scheduler, intervals, bridge }
}

// ---------------------------------------------------------------------------
// Registry: order, disposer, duplicates, frozen snapshots
// ---------------------------------------------------------------------------

test('注册表：overlay 按 order 升序、同 order 按注册序，快照冻结且引用稳定', () => {
  const registry = createExtensionRegistry()
  registry.registerOverlay({ id: 'late', order: 5, component })
  registry.registerOverlay({ id: 'first-zero', order: 0, component })
  registry.registerOverlay({ id: 'second-zero', order: 0, component })
  const snapshot = registry.getOverlaysSnapshot()
  assert.deepEqual(snapshot.map((row) => row.id), ['first-zero', 'second-zero', 'late'])
  assert.ok(Object.isFrozen(snapshot), '快照必须冻结')
  assert.equal(registry.getOverlaysSnapshot(), snapshot, '无变更时必须返回同一引用')

  registry.registerOverlay({ id: 'middle', order: 1, component })
  assert.notEqual(registry.getOverlaysSnapshot(), snapshot, '变更后必须重建快照')
  assert.deepEqual(registry.getOverlaysSnapshot().map((row) => row.id), [
    'first-zero',
    'second-zero',
    'middle',
    'late',
  ])
})

test('注册表：tools section 带标题排序，重复 id 抛错，disposer 幂等且可重用 id', () => {
  const registry = createExtensionRegistry()
  let notified = 0
  const off = registry.subscribeToolsSections(() => {
    notified += 1
  })
  registry.registerToolsSection({ id: 't-late', order: 2, title: 'Late', component })
  const disposeEarly = registry.registerToolsSection({ id: 't-early', order: -1, title: 'Early', component })
  assert.deepEqual(registry.getToolsSectionsSnapshot().map((row) => row.id), ['t-early', 't-late'])
  assert.equal(registry.getToolsSectionsSnapshot()[0].title, 'Early')
  assert.equal(notified, 2)

  assert.throws(
    () => registry.registerToolsSection({ id: 't-early', order: 0, title: 'Dup', component }),
    /\[duplicate_tools_section\]/,
  )
  disposeEarly()
  disposeEarly()
  assert.equal(notified, 3, '幂等 disposer 只能通知一次')
  // The id is free again after disposal.
  registry.registerToolsSection({ id: 't-early', order: 0, title: 'Again', component })
  assert.deepEqual(registry.getToolsSectionsSnapshot().map((row) => row.title), ['Again', 'Late'])
  off()
  registry.registerToolsSection({ id: 't-off', order: 0, title: 'Off', component })
  assert.equal(notified, 4, '退订后不再通知')
})

test('注册表：非法 id / component / order 被拒绝，duplicate_overlay 前缀明确', () => {
  const registry = createExtensionRegistry()
  assert.throws(() => registry.registerOverlay({ id: '', component }), /\[invalid_overlay\]/)
  assert.throws(() => registry.registerOverlay({ id: 'x' }), /\[invalid_overlay\]/)
  assert.throws(() => registry.registerOverlay({ id: 'x', component: 'nope' }), /\[invalid_overlay\]/)
  assert.throws(() => registry.registerOverlay({ id: 'x', component, order: Number.NaN }), /\[invalid_overlay\]/)
  assert.throws(() => registry.registerOverlay({ id: 'x', component, order: Infinity }), /\[invalid_overlay\]/)
  registry.registerOverlay({ id: 'x', component })
  assert.throws(() => registry.registerOverlay({ id: 'x', component }), /\[duplicate_overlay\]/)
  registry.reset()
  assert.equal(registry.getOverlaysSnapshot().length, 0)
  assert.equal(registry.getToolsSectionsSnapshot().length, 0)
})

test('注册表：tools section 的非法 id / component / order 抛 invalid_tools_section，快照缓存稳定', () => {
  const registry = createExtensionRegistry()
  assert.throws(() => registry.registerToolsSection({ id: '', component }), /\[invalid_tools_section\]/)
  assert.throws(() => registry.registerToolsSection({ id: 't', title: 'T' }), /\[invalid_tools_section\]/)
  assert.throws(() => registry.registerToolsSection({ id: 't', title: 'T', component: 42 }), /\[invalid_tools_section\]/)
  assert.throws(
    () => registry.registerToolsSection({ id: 't', title: 'T', component, order: Number.NaN }),
    /\[invalid_tools_section\]/,
  )
  assert.throws(
    () => registry.registerToolsSection({ id: 't', title: 'T', component, order: -Infinity }),
    /\[invalid_tools_section\]/,
  )

  const empty = registry.getToolsSectionsSnapshot()
  assert.equal(registry.getToolsSectionsSnapshot(), empty, '空注册表也必须返回缓存快照')
  registry.registerToolsSection({ id: 't', title: 'T', component })
  const filled = registry.getToolsSectionsSnapshot()
  assert.notEqual(filled, empty, '注册后必须重建快照')
  assert.equal(registry.getToolsSectionsSnapshot(), filled, '无变更必须返回同一引用')
  assert.ok(Object.isFrozen(filled[0]), '快照行对象也必须冻结')
})

test('注册表：tools section title 类型校验——非字符串在注册点拒绝，字符串/undefined/null 保持原值', () => {
  const registry = createExtensionRegistry()
  let notified = 0
  const off = registry.subscribeToolsSections(() => {
    notified += 1
  })
  const empty = registry.getToolsSectionsSnapshot()

  // 对象/函数/Symbol 到 React 渲染期才报错，number/boolean 则会被当成合法文案；
  // 五种都必须在这里早失败，且不得留下半注册或触发订阅。
  for (const title of [{ text: 'boom' }, () => 'boom', Symbol('boom'), 42, true]) {
    assert.throws(
      () => registry.registerToolsSection({ id: 'bad-title', title, component }),
      /\[invalid_tools_section\] title must be a string/,
      `title=${String(title)} 必须在注册点被拒绝`,
    )
    assert.equal(registry.getToolsSectionsSnapshot(), empty, '非法 title 不得重建快照')
    assert.equal(registry.getToolsSectionsSnapshot().length, 0, '非法 title 不得产生半注册')
    assert.equal(notified, 0, '非法 title 不得通知订阅者')
  }

  registry.registerToolsSection({ id: 'str', title: 'Title', component })
  registry.registerToolsSection({ id: 'undef', component })
  registry.registerToolsSection({ id: 'null', title: null, component })
  const rows = registry.getToolsSectionsSnapshot()
  assert.deepEqual(rows.map((row) => row.id), ['str', 'undef', 'null'])
  assert.equal(rows[0].title, 'Title', '字符串 title 原样进入快照')
  assert.equal(rows[1].title, undefined, '缺省 title 保持 undefined，由渲染层归一为空串')
  assert.equal(rows[2].title, null, 'null title 保持 null，由渲染层归一为空串')
  assert.equal(notified, 3)

  // 已有合法条目时，后续非法 title 也不得改动快照或通知。
  assert.throws(
    () => registry.registerToolsSection({ id: 'late-bad', title: { text: 'boom' }, component }),
    /\[invalid_tools_section\] title must be a string/,
  )
  assert.equal(registry.getToolsSectionsSnapshot(), rows, '失败注册不得重建快照')
  assert.equal(notified, 3, '失败注册不得通知订阅者')

  // overlay 注册路径不校验也不携带 title，既有行为不变。
  assert.doesNotThrow(() => registry.registerOverlay({ id: 'ov-title', title: { text: 'boom' }, component }))
  assert.equal(registry.getOverlaysSnapshot().length, 1)
  assert.equal(registry.getOverlaysSnapshot()[0].title, undefined, 'overlay 行不含 title 字段')
  assert.equal(notified, 3, 'overlay 注册不通知 tools section 订阅者')
  off()
})

test('注册表 Hook：react-stub 返回 undefined 时兜底为空数组', () => {
  assert.ok(Array.isArray(useRegisteredOverlays()))
  assert.ok(Array.isArray(useRegisteredToolsSections()))
  assert.equal(defaultExtensionRegistry.getOverlaysSnapshot().length, 0)
})

// ---------------------------------------------------------------------------
// Surface resolution
// ---------------------------------------------------------------------------

test('surface 解析：surfaceId 精确匹配，null sessionId 只能按 surfaceId 找', () => {
  const { bridge } = makeHarness()
  const solo = makeSurfaceRecord({ surfaceId: 'solo', sessionId: null })
  const disposeSolo = bridge.registerSurface(solo)
  assert.equal(bridge.resolveSurface('solo'), solo, '必须返回注册时的同一对象')
  assert.equal(bridge.resolveSurface(null), null)
  assert.equal(bridge.resolveSurface(''), null)
  assert.equal(bridge.resolveSurface(42), null)
  assert.equal(bridge.resolveSurface('missing'), null)
  assert.throws(() => bridge.registerSurface(makeSurfaceRecord({ surfaceId: 'solo' })), /\[duplicate_surface\]/)
  assert.throws(() => bridge.registerSurface({}), /\[invalid_surface\]/)
  disposeSolo()
  assert.equal(bridge.resolveSurface('solo'), null)
  assert.doesNotThrow(() => disposeSolo())
})

test('surface 解析：同 sessionId 取最新 seq，释放后回退到前一个；精确 id 优先于同值 sessionId', () => {
  const { bridge } = makeHarness()
  const first = makeSurfaceRecord({ surfaceId: 'first', sessionId: 'shared' })
  const second = makeSurfaceRecord({ surfaceId: 'second', sessionId: 'shared' })
  const disposeFirst = bridge.registerSurface(first)
  const disposeSecond = bridge.registerSurface(second)
  assert.ok(second.seq > first.seq, 'seq 必须递增')
  assert.equal(bridge.resolveSurface('shared'), second)
  disposeSecond()
  assert.equal(bridge.resolveSurface('shared'), first)
  assert.equal(bridge.resolveSurface('second'), null)
  disposeFirst()
  assert.equal(bridge.resolveSurface('shared'), null)

  const bySession = makeSurfaceRecord({ surfaceId: 'by-session', sessionId: 'token-1' })
  const byId = makeSurfaceRecord({ surfaceId: 'token-1', sessionId: 'other' })
  bridge.registerSurface(bySession)
  bridge.registerSurface(byId)
  assert.equal(bridge.resolveSurface('token-1'), byId, 'surfaceId 精确匹配优先')
})

test('surface 解析：非字符串 sessionId 归一为 null，非法监听器不建立任何订阅', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'norm', sessionId: 42 })
  bridge.registerSurface(record)
  assert.equal(record.sessionId, null, '非字符串 sessionId 归一为 null（ViewerPanel 口径）')
  assert.equal(bridge.resolveSurface('norm'), record)
  assert.equal(bridge.resolveSurface(42), null, '只有字符串 token 参与解析')

  // A non-function listener is ignored instead of throwing inside the host.
  assert.equal(typeof bridge.onCameraChange('norm', [0, 0, 0], null), 'function')
  assert.equal(record.calls.onCameraMove.length, 0, '非法相机监听不得挂载 move 监听')
  assert.equal(typeof bridge.onSelectionChange('norm', 'nope'), 'function')
  assert.equal(typeof bridge.onLayersChange('norm', undefined), 'function')
  assert.equal(intervals.activeCount(), 0, '非法轮询监听不得启动定时器')
})

// ---------------------------------------------------------------------------
// Camera: read / write / echo suppression
// ---------------------------------------------------------------------------

test('相机：getCameraPose 同步取姿态，异常回 null；setCameraPose 只丢弃回显，用户手势立即送达', () => {
  const { bridge, scheduler } = makeHarness()
  const anchor = [114.3, 30.5, 20]
  assert.equal(bridge.getCameraPose('missing', anchor), null)
  assert.equal(bridge.setCameraPose('missing', anchor, {}), null)

  const record = makeSurfaceRecord({ surfaceId: 'cam' })
  bridge.registerSurface(record)
  const pose = { headingDeg: 12, pitchDeg: -30, rangeM: 900, targetOffsetEnu: [0, 0, 0], fovDeg: 55 }
  const seen = []
  bridge.onCameraChange('cam', anchor, (next) => seen.push(next))
  assert.equal(record.calls.onCameraMove.length, 1)

  assert.equal(bridge.getCameraPose('cam', anchor), record.pose)
  assert.equal(record.calls.readPose[0], anchor)

  assert.equal(bridge.setCameraPose('cam', anchor, pose), pose)
  assert.deepEqual(record.calls.applyPose, [{ anchorWgs84: anchor, pose }])
  assert.equal(record.lastAppliedPose, pose, '程序化写入的姿态必须登记为回显基准')

  // Cesium raises exactly one deferred moveEnd for a programmatic write, and
  // that echo is the ONLY event dropped.
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 0, '回显不得排队 rAF')
  assert.equal(seen.length, 0)

  // The next gesture moves the camera somewhere else: pass it through at once.
  record.pose = { ...pose, headingDeg: 47 }
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 1, '用户手势必须立即排队')
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 1)
  assert.deepEqual(seen[0], record.pose)

  // Several moves inside one frame coalesce into a single listener call.
  record.emitCameraMove()
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 1)
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 2)

  const broken = makeSurfaceRecord({
    surfaceId: 'broken',
    readPose: () => {
      throw new Error('readPose boom')
    },
  })
  bridge.registerSurface(broken)
  const brokenSeen = []
  bridge.onCameraChange('broken', anchor, (next) => brokenSeen.push(next))
  assert.equal(bridge.getCameraPose('broken', anchor), null)
  broken.emitCameraMove()
  scheduler.flush()
  assert.deepEqual(brokenSeen, [null], 'readPose 抛错时监听收到 null，不中断帧')
})

test('相机回显：相同姿态（0 回显）不吞用户手势；丢弃上限 2 次，超时后自动失效', () => {
  let clock = 0
  const { bridge, scheduler } = makeHarness({ now: () => clock })
  const anchor = [1, 2, 3]
  const current = { headingDeg: 10, pitchDeg: -20, rangeM: 500, targetOffsetEnu: [1, 2, 3], fovDeg: 60 }
  const record = makeSurfaceRecord({ surfaceId: 'echo-limit', pose: current })
  bridge.registerSurface(record)
  const seen = []
  bridge.onCameraChange('echo-limit', anchor, (pose) => seen.push(pose))

  // Identical pose: Cesium emits no moveEnd, so the following gesture must not
  // be mistaken for an echo and swallowed.
  bridge.setCameraPose('echo-limit', anchor, current)
  record.pose = { ...current, headingDeg: 200 }
  record.emitCameraMove()
  assert.equal(scheduler.flush(), 1, '相同姿态后的第一次手势必须立即送达')
  assert.equal(seen.length, 1)

  // A pose that keeps matching cannot suppress more than two events.
  bridge.setCameraPose('echo-limit', anchor, { ...current, headingDeg: 30 })
  record.emitCameraMove()
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 0, '两次回显被丢弃')
  assert.equal(seen.length, 1)
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 1, '第三次相同事件超出上限，必须转发')
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 2)

  // A marker whose echo never arrives expires instead of suppressing later.
  clock += 5000
  bridge.setCameraPose('echo-limit', anchor, { ...current, headingDeg: 40 })
  clock += 5000
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 1, '超时后相同姿态的移动也必须转发')
  assert.equal(scheduler.flush(), 1)
  assert.equal(seen.length, 3)
})

test('相机订阅：同一 surface 只挂一个相机监听，最后一个退订或销毁 surface 时释放', () => {
  const { bridge, scheduler } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'cam-life' })
  const dispose = bridge.registerSurface(record)
  const first = []
  const second = []
  const offFirst = bridge.onCameraChange('cam-life', [1, 2, 3], (pose) => first.push(pose))
  const offSecond = bridge.onCameraChange('cam-life', [4, 5, 6], (pose) => second.push(pose))
  assert.equal(record.calls.onCameraMove.length, 1, '两个订阅共用一个 record.onCameraMove')

  record.emitCameraMove()
  scheduler.flush()
  assert.equal(first.length, 1)
  assert.equal(second.length, 1)
  assert.deepEqual(record.calls.readPose, [[1, 2, 3], [4, 5, 6]], '每个订阅用自己的 anchor 读姿态')

  offFirst()
  assert.equal(record.cameraListenerCount(), 1, '还有订阅时保留相机监听')
  offSecond()
  assert.equal(record.cameraListenerCount(), 0, '最后一个退订释放相机监听')
  record.emitCameraMove()
  assert.equal(scheduler.flush(), 0)

  const late = []
  bridge.onCameraChange('cam-life', [0, 0, 0], (pose) => late.push(pose))
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 1)
  dispose()
  assert.equal(record.cameraListenerCount(), 0, '销毁 surface 释放相机监听')
  assert.equal(scheduler.pendingCount(), 0, '销毁 surface 取消已排队的帧')
  scheduler.flush()
  assert.equal(late.length, 0)
  assert.equal(bridge.resolveSurface('cam-life'), null)
})

// ---------------------------------------------------------------------------
// Occlusion: pending pose replay
// ---------------------------------------------------------------------------

test('occluded：暂存 pendingPose，恢复可见时补同步并抑制回环', () => {
  const { bridge, scheduler } = makeHarness()
  assert.equal(bridge.setOverlayOccluded('missing', true), false)

  const record = makeSurfaceRecord({ surfaceId: 'occ' })
  bridge.registerSurface(record)
  const anchor = [10, 20, 30]
  const poseA = { headingDeg: 90, pitchDeg: -20, rangeM: 500 }
  assert.equal(bridge.setOverlayOccluded('occ', true), true)
  assert.equal(bridge.setCameraPose('occ', anchor, poseA), null, '无历史姿态时返回 null')
  assert.equal(record.calls.applyPose.length, 0, '被遮挡时不得直接 applyPose')
  assert.deepEqual(record.pendingPose, { anchorWgs84: anchor, pose: poseA })

  const updates = []
  bridge.onCameraChange('occ', anchor, (pose) => updates.push(pose))
  assert.equal(bridge.setOverlayOccluded('occ', false), true)
  assert.deepEqual(record.calls.applyPose, [{ anchorWgs84: anchor, pose: poseA }], '恢复时补同步暂存姿态')
  assert.equal(record.pendingPose, null)
  assert.equal(record.lastAppliedPose, record.lastPose, '补同步的姿态也必须登记为回显基准')
  assert.deepEqual(record.lastPose, poseA)
  record.emitCameraMove()
  assert.equal(scheduler.pendingCount(), 0, '补同步的回显被丢弃，不得排队')
  assert.equal(updates.length, 0)
  // A real gesture after the restore is not an echo and passes immediately.
  record.pose = { headingDeg: 135, pitchDeg: -25, rangeM: 600 }
  record.emitCameraMove()
  scheduler.flush()
  assert.equal(updates.length, 1)

  const poseB = { headingDeg: 180, pitchDeg: -10, rangeM: 800 }
  bridge.setOverlayOccluded('occ', true)
  assert.deepEqual(bridge.setCameraPose('occ', anchor, poseB), poseA, '再次遮挡时返回 lastPose')
  assert.deepEqual(record.pendingPose, { anchorWgs84: anchor, pose: poseB })
  bridge.setOverlayOccluded('occ', false)
  assert.equal(record.calls.applyPose.length, 2)
  assert.deepEqual(record.lastPose, poseB)
  // A second "visible" without a pending pose must not apply again.
  assert.equal(bridge.setOverlayOccluded('occ', false), true)
  assert.equal(record.calls.applyPose.length, 2)
})

// ---------------------------------------------------------------------------
// Polling: selection / layers change detection
// ---------------------------------------------------------------------------

test('selection 轮询：首次给当前值，仅 key 变化时回调，退订清理定时器', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'sel' })
  bridge.registerSurface(record)
  assert.equal(intervals.activeCount(), 0, '无监听时不得启动轮询')

  const seen = []
  const off = bridge.onSelectionChange('sel', (selection) => seen.push(selection))
  assert.equal(intervals.activeCount(), 1, '首个监听启动轮询')

  const selectionA = { kind: 'point', created_at: 111, ring: [[1, 2], [1, 2]] }
  record.selection = selectionA
  intervals.tick()
  assert.equal(seen.length, 1)
  assert.equal(seen[0], selectionA, 'selection 传原对象')

  intervals.tick()
  assert.equal(seen.length, 1, 'key 未变不回调')
  record.selection = { ...selectionA }
  intervals.tick()
  assert.equal(seen.length, 1, '内容相同的新对象 key 也未变')

  record.selection = { ...selectionA, created_at: 222 }
  intervals.tick()
  assert.equal(seen.length, 2, 'created_at 变化触发回调')
  record.selection = { ...selectionA, created_at: 222, ring: [[9, 9]] }
  intervals.tick()
  assert.equal(seen.length, 3, '首点变化触发回调')

  off()
  off()
  assert.equal(intervals.activeCount(), 0, '最后一个退订清理定时器')
  assert.equal(intervals.cleared.length, 1, 'clearInterval 只调用一次')
  assert.equal(intervals.tick(), 0)
  assert.equal(seen.length, 3)
})

test('selection 轮询：null 时回调原始 null，getSelection 抛错不中断定时器', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'sel-null' })
  bridge.registerSurface(record)
  const seen = []
  bridge.onSelectionChange('sel-null', (selection) => seen.push(selection))
  intervals.tick()
  assert.deepEqual(seen, [null])
  let throwOnce = true
  record.getSelection = () => {
    if (throwOnce) {
      throwOnce = false
      throw new Error('selection boom')
    }
    return { kind: 'screen', created_at: 1, ring: [] }
  }
  intervals.tick()
  assert.equal(seen.length, 1, '读取异常不回调也不中断')
  intervals.tick()
  assert.equal(seen.length, 2, '异常恢复后继续轮询')
})

test('layers 轮询：传 [{id,name,visible}]，监听抛错不中断，同类多监听共用定时器', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'layers' })
  bridge.registerSurface(record)
  const layersA = [
    { id: 'l1', name: 'L1', visible: true, tileset: { hidden: 'internal' } },
    { id: 'l2', name: 'L2', visible: false },
  ]
  record.layers = layersA
  const seen = []
  let throws = 0
  const offThrow = bridge.onLayersChange('layers', () => {
    throws += 1
    throw new Error('listener boom')
  })
  const off = bridge.onLayersChange('layers', (rows) => seen.push(rows))
  assert.equal(intervals.activeCount(), 1, '同一 surface 同类监听共用一个定时器')

  intervals.tick()
  assert.equal(throws, 1)
  assert.deepEqual(seen, [
    [
      { id: 'l1', name: 'L1', visible: true },
      { id: 'l2', name: 'L2', visible: false },
    ],
  ])
  assert.equal(seen[0][0].tileset, undefined, '内部 Cesium 对象不外泄')

  intervals.tick()
  assert.equal(seen.length, 1, 'key 未变不回调')
  record.layers = [layersA[0], { ...layersA[1], name: 'Renamed' }]
  intervals.tick()
  assert.equal(seen.length, 1, '名称变化不影响 id:visible key')
  record.layers = [{ ...layersA[0], visible: false }, layersA[1]]
  intervals.tick()
  assert.equal(seen.length, 2, 'visible 变化触发回调')
  assert.equal(seen[1][0].visible, false)

  offThrow()
  assert.equal(intervals.activeCount(), 1, '仍有监听时保留定时器')
  off()
  assert.equal(intervals.activeCount(), 0)
  assert.equal(intervals.cleared.length, 1)
})

test('surface disposer：清理轮询定时器、监听集合与 pendingPose', () => {
  const { bridge, intervals, scheduler } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'dispose-all' })
  const dispose = bridge.registerSurface(record)
  bridge.onSelectionChange('dispose-all', () => {})
  bridge.onLayersChange('dispose-all', () => {})
  bridge.onCameraChange('dispose-all', [0, 0, 0], () => {})
  bridge.setOverlayOccluded('dispose-all', true)
  bridge.setCameraPose('dispose-all', [0, 0, 0], { headingDeg: 1 })
  assert.equal(intervals.activeCount(), 2)
  assert.equal(record.cameraListenerCount(), 1)
  assert.ok(record.pendingPose !== null)

  dispose()
  assert.equal(intervals.activeCount(), 0)
  assert.equal(intervals.cleared.length, 2)
  assert.equal(record.cameraListenerCount(), 0)
  assert.equal(record.pendingPose, null)
  assert.equal(record.polls.selection.listeners.size, 0)
  assert.equal(record.polls.layers.listeners.size, 0)
  assert.equal(bridge.resolveSurface('dispose-all'), null)
  assert.equal(scheduler.pendingCount(), 0)
})

// ---------------------------------------------------------------------------
// Delegation and the public service object
// ---------------------------------------------------------------------------

test('flyTo / setLayerVisible / loadLayer：实参原样透传，返回 Promise，无 surface 返回 null', async () => {
  const { bridge } = makeHarness()
  assert.equal(await bridge.flyTo('missing', { lon: 1 }), null)
  assert.equal(await bridge.setLayerVisible('missing', 'l1', true), null)
  assert.equal(await bridge.loadLayer('missing', { path: 'x' }), null)

  const record = makeSurfaceRecord({ surfaceId: 'delegate' })
  bridge.registerSurface(record)
  const flyArgs = { lon: 114, lat: 30, height: 100 }
  const flying = bridge.flyTo('delegate', flyArgs)
  assert.ok(flying instanceof Promise)
  assert.deepEqual(await flying, { ok: true, args: flyArgs })
  assert.equal(record.calls.flyTo[0], flyArgs, '实参按引用透传')

  const setVisible = bridge.setLayerVisible('delegate', 'layer-1', false)
  assert.ok(setVisible instanceof Promise)
  assert.equal(await setVisible, true)
  assert.deepEqual(record.calls.setLayerVisible[0], { layer: 'layer-1', visible: false })

  const loadArgs = { path: 'a/b' }
  assert.deepEqual(await bridge.loadLayer('delegate', loadArgs), { ok: true, args: loadArgs })
  assert.equal(record.calls.loadLayer[0], loadArgs)

  const failing = makeSurfaceRecord({
    surfaceId: 'failing',
    flyTo: () => {
      throw new Error('fly boom')
    },
  })
  bridge.registerSurface(failing)
  await assert.rejects(bridge.flyTo('failing', {}), /fly boom/)
})

test('bridge 委托 registry 注册，digitalEarthClientApi 冻结且不暴露内部方法', () => {
  const { bridge, registry } = makeHarness()
  const disposeOverlay = bridge.registerOverlay({ id: 'overlay-1', order: 0, component })
  bridge.registerToolsSection({ id: 'section-1', order: 0, title: 'Section', component })
  assert.deepEqual(registry.getOverlaysSnapshot().map((row) => row.id), ['overlay-1'])
  assert.equal(registry.getToolsSectionsSnapshot()[0].title, 'Section')
  disposeOverlay()
  assert.equal(registry.getOverlaysSnapshot().length, 0)

  assert.ok(Object.isFrozen(digitalEarthClientApi))
  assert.equal(digitalEarthClientApi.version, '1.0')
  assert.equal(defaultExtensionBridge.version, '1.0')
  for (const name of [
    'registerOverlay',
    'registerToolsSection',
    'getCameraPose',
    'setCameraPose',
    'onCameraChange',
    'onSelectionChange',
    'onLayersChange',
    'flyTo',
    'setLayerVisible',
    'loadLayer',
    'openPanel',
    'setOverlayOccluded',
  ]) {
    assert.equal(typeof digitalEarthClientApi[name], 'function', `缺少服务方法 ${name}`)
  }
  assert.equal(digitalEarthClientApi.reset, undefined)
  assert.equal(digitalEarthClientApi.registerSurface, undefined)
  assert.equal(digitalEarthClientApi.resolveSurface, undefined)
  assert.doesNotThrow(() => digitalEarthClientApi.openPanel())
})

// The frozen service object is a hand-written 12-entry binding table; a swapped
// entry (e.g. getCameraPose → setCameraPose) must fail here, not downstream.
const PUBLIC_SERVICE_METHODS = [
  'registerOverlay',
  'registerToolsSection',
  'getCameraPose',
  'setCameraPose',
  'onCameraChange',
  'onSelectionChange',
  'onLayersChange',
  'flyTo',
  'setLayerVisible',
  'loadLayer',
  'openPanel',
  'setOverlayOccluded',
]

/** Real timers: the singleton bridge flushes camera frames through rAF → setTimeout. */
const waitFor = async (predicate, timeoutMs = 100) => {
  const deadline = Date.now() + timeoutMs
  while (!predicate() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return predicate()
}

test('公开服务 digitalEarthClientApi：12 项绑定逐一委托 defaultExtensionBridge，行为观测落到单例', async () => {
  // 键集合（version 之外恰为 12 项，顺序即绑定顺序）与逐项委托身份。
  assert.deepEqual(
    Object.keys(digitalEarthClientApi).filter((key) => key !== 'version'),
    PUBLIC_SERVICE_METHODS,
    '公开服务只能暴露这 12 个方法，多一项或少一项都必须失败',
  )
  assert.deepEqual(
    Object.keys(digitalEarthClientApi),
    ['version', ...PUBLIC_SERVICE_METHODS],
    '公开服务的完整键集必须是 version + 12 个方法',
  )
  for (const name of PUBLIC_SERVICE_METHODS) {
    assert.equal(typeof defaultExtensionBridge[name], 'function', `单例缺少方法 ${name}`)
    // 身份比较即可抓住错绑：任何一项指到别的方法都会在这里失败。
    assert.equal(digitalEarthClientApi[name], defaultExtensionBridge[name])
  }

  // 以下全部经公开对象调用，确认绑定后的行为真的落到单例而不是空壳。
  const disposers = []
  try {
    const disposeOverlay = digitalEarthClientApi.registerOverlay({ id: 'api-overlay', order: 0, component })
    disposers.push(disposeOverlay)
    const disposeSection = digitalEarthClientApi.registerToolsSection({
      id: 'api-section',
      order: 0,
      title: 'API Section',
      component,
    })
    disposers.push(disposeSection)
    assert.deepEqual(defaultExtensionRegistry.getOverlaysSnapshot().map((row) => row.id), ['api-overlay'])
    assert.deepEqual(defaultExtensionRegistry.getToolsSectionsSnapshot().map((row) => row.id), ['api-section'])
    disposeOverlay()
    assert.equal(defaultExtensionRegistry.getOverlaysSnapshot().length, 0, 'overlay disposer 后必须从单例快照消失')
    disposeSection()
    assert.equal(defaultExtensionRegistry.getToolsSectionsSnapshot().length, 0, 'tools section disposer 后必须从单例快照消失')

    const surface = makeSurfaceRecord({ surfaceId: 'api-delegate', sessionId: 'api-session' })
    const disposeSurface = defaultExtensionBridge.registerSurface(surface)
    disposers.push(disposeSurface)
    assert.equal(defaultExtensionBridge.resolveSurface('api-delegate'), surface, '前置：surface 已注册到单例')

    const anchor = [114.3, 30.5, 20]
    const pose = { headingDeg: 33, pitchDeg: -25, rangeM: 800, targetOffsetEnu: [0, 0, 0], fovDeg: 50 }

    assert.equal(digitalEarthClientApi.getCameraPose('api-delegate', anchor), surface.pose)
    assert.equal(surface.calls.readPose.at(-1), anchor, 'getCameraPose 必须委托到 record.readPose')
    assert.equal(digitalEarthClientApi.getCameraPose('api-session', anchor), surface.pose, 'sessionId 也解析到同一 surface')
    assert.equal(digitalEarthClientApi.getCameraPose('missing', anchor), null)

    assert.equal(digitalEarthClientApi.setCameraPose('api-delegate', anchor, pose), pose)
    assert.deepEqual(surface.calls.applyPose, [{ anchorWgs84: anchor, pose }], 'setCameraPose 必须委托到 record.applyPose')

    const flyArgs = { lon: 114.3, lat: 30.5, height: 700 }
    const flying = digitalEarthClientApi.flyTo('api-delegate', flyArgs)
    assert.ok(flying instanceof Promise)
    assert.deepEqual(await flying, { ok: true, args: flyArgs })
    assert.equal(surface.calls.flyTo[0], flyArgs)

    const setVisible = digitalEarthClientApi.setLayerVisible('api-delegate', 'api-layer', false)
    assert.ok(setVisible instanceof Promise)
    assert.equal(await setVisible, true)
    assert.deepEqual(surface.calls.setLayerVisible[0], { layer: 'api-layer', visible: false })

    const loadArgs = { path: 'api/layer.json' }
    const loading = digitalEarthClientApi.loadLayer('api-delegate', loadArgs)
    assert.ok(loading instanceof Promise)
    assert.deepEqual(await loading, { ok: true, args: loadArgs })
    assert.equal(surface.calls.loadLayer[0], loadArgs)
    assert.equal(await digitalEarthClientApi.flyTo('missing', {}), null, '无法解析 surface 时 flyTo 必须返回 null')

    const seen = []
    const offCamera = digitalEarthClientApi.onCameraChange('api-delegate', anchor, (next) => seen.push(next))
    disposers.push(offCamera)
    assert.equal(typeof offCamera, 'function')
    assert.equal(surface.calls.onCameraMove.length, 1, 'onCameraChange 必须在 record 上挂相机监听')
    // 一次程序化写入只产生一个回显：回显被丢弃，紧随的真实手势立即送达。
    surface.emitCameraMove()
    assert.equal(seen.length, 0, '程序化姿态的回显不得回调')
    surface.pose = { ...pose, headingDeg: 120 }
    surface.emitCameraMove()
    assert.ok(await waitFor(() => seen.length === 1), '相机帧必须在 100ms 内落到监听器')
    assert.equal(seen[0], surface.pose)
    offCamera()
    assert.equal(surface.cameraListenerCount(), 0, '退订必须释放 record 上的相机监听')

    const offSelection = digitalEarthClientApi.onSelectionChange('api-delegate', () => {})
    disposers.push(offSelection)
    assert.equal(typeof offSelection, 'function')
    offSelection()
    const offLayers = digitalEarthClientApi.onLayersChange('api-delegate', () => {})
    disposers.push(offLayers)
    assert.equal(typeof offLayers, 'function')
    offLayers()

    assert.equal(digitalEarthClientApi.setOverlayOccluded('api-delegate', true), true)
    assert.equal(surface.occluded, true)
    assert.equal(digitalEarthClientApi.setOverlayOccluded('api-delegate', false), true)
    assert.equal(surface.occluded, false)
    assert.equal(digitalEarthClientApi.setOverlayOccluded('missing', true), false)

    assert.doesNotThrow(() => digitalEarthClientApi.openPanel())
  } finally {
    // 已提前 dispose 的条目重复调用是幂等的；reset 清掉单例注册表，避免污染后续用例。
    for (const dispose of disposers) {
      try { dispose() } catch { /* 幂等 disposer 不应抛错 */ }
    }
    defaultExtensionRegistry.reset()
  }
})

// ---------------------------------------------------------------------------
// useSurfaceExtensionBinding
// ---------------------------------------------------------------------------

test('useSurfaceExtensionBinding：生成 mv-surface id，effect 注册代理并在清理时注销', () => {
  const effects = []
  const originalUseEffect = ReactStub.useEffect
  ReactStub.useEffect = (factory) => {
    effects.push(factory())
  }
  try {
    const deps = {
      sessionId: 'hook-session',
      docked: true,
      readPose: () => ({ headingDeg: 1 }),
      applyPose: () => ({}),
      getSelection: () => null,
      getLayers: () => [],
      flyTo: () => null,
      setLayerVisible: () => true,
      loadLayer: () => null,
      onCameraMove: () => () => {},
    }
    const surfaceId = useSurfaceExtensionBinding(deps)
    assert.match(surfaceId, /^mv-surface-\d+$/)
    assert.equal(effects.length, 1, 'effect 必须注册 surface')
    const record = defaultExtensionBridge.resolveSurface(surfaceId)
    assert.ok(record !== null)
    assert.equal(record.sessionId, 'hook-session')
    assert.equal(record.docked, true)
    assert.deepEqual(defaultExtensionBridge.getCameraPose(surfaceId, [0, 0, 0]), { headingDeg: 1 })

    // The proxies read the latest deps, so a re-render needs no re-registration.
    deps.readPose = () => ({ headingDeg: 2 })
    assert.deepEqual(defaultExtensionBridge.getCameraPose(surfaceId, [0, 0, 0]), { headingDeg: 2 })

    effects[0]()
    assert.equal(defaultExtensionBridge.resolveSurface(surfaceId), null, '清理函数注销 surface')
    const otherId = useSurfaceExtensionBinding({ sessionId: 'other' })
    assert.notEqual(otherId, surfaceId)
    effects[1]()
    assert.equal(defaultExtensionBridge.resolveSurface(otherId), null)
  } finally {
    ReactStub.useEffect = originalUseEffect
    defaultExtensionRegistry.reset()
  }
})
