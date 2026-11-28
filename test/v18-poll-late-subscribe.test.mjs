/**
 * v1.8 poll late-subscribe (R1-13 / R1-17 regression).
 *
 * Selection, layers and the overlay-occlusion flag share the same "not yet"
 * window as the camera: a child overlay's effect runs before the panel's own
 * effect registers the surface, so its `surfaceId`/`sessionId` calls arrive
 * first. The camera queue was repaired in F3; these tests pin the same contract
 * for the two poll APIs — park, adopt on registration, deliver the first frame —
 * and for `setOverlayOccluded`, whose flag used to be dropped silently.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const { createExtensionBridge } = await import('../src/client/scene/extension-bridge.js')
const { createExtensionRegistry } = await import('../src/client/scene/extension-registry.js')
const { makeSurfaceRecord, makeFakeInterval, makeManualScheduler } = await import(
  './helpers/extension-surface-fixture.mjs'
)
const { readRepoFile } = await import('./helpers/source.mjs')

function makeHarness() {
  const intervals = makeFakeInterval()
  const scheduler = makeManualScheduler()
  const bridge = createExtensionBridge({
    registry: createExtensionRegistry(),
    raf: scheduler.raf,
    caf: scheduler.caf,
    setIntervalFn: intervals.setIntervalFn,
    clearIntervalFn: intervals.clearIntervalFn,
    pollMs: 200,
  })
  return { bridge, intervals }
}

// ---------------------------------------------------------------------------
// P1: subscribe before register (child effect before the panel's effect)
// ---------------------------------------------------------------------------

test('P1：先订阅选区/图层、后注册——注册即补发各自当前值一次，并启动两条轮询', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'late-polls' })
  record.selection = { kind: 'building', created_at: 7, ring: [[1, 2], [3, 4]] }
  record.layers = [{ id: 'l1', name: 'L1', visible: true, tileset: { hidden: 'internal' } }]
  const selections = []
  const layers = []
  const offSelection = bridge.onSelectionChange('late-polls', (value) => selections.push(value))
  const offLayers = bridge.onLayersChange('late-polls', (rows) => layers.push(rows))

  assert.equal(typeof offSelection, 'function', '未注册时也必须返回可调用的退订器')
  assert.equal(typeof offLayers, 'function')
  assert.equal(intervals.activeCount(), 0, '注册前不得启动任何轮询定时器')
  assert.deepEqual(selections, [], '注册前不得回调')
  assert.deepEqual(layers, [])

  bridge.registerSurface(record)
  assert.equal(intervals.activeCount(), 2, '注册后 selection / layers 各启动一条轮询')
  assert.deepEqual(selections, [record.selection], '注册时必须补发当前选区一次')
  assert.deepEqual(layers, [[{ id: 'l1', name: 'L1', visible: true }]], '图层只外泄公开字段')

  // key 未变：首帧之后的 tick 不重复回调。
  assert.equal(intervals.tick(), 2)
  assert.equal(selections.length, 1)
  assert.equal(layers.length, 1)

  // key 变化：补挂的是真轮询，而不是一次性回放。
  record.selection = { ...record.selection, created_at: 8 }
  record.layers = [{ id: 'l1', name: 'L1', visible: false }]
  intervals.tick()
  assert.equal(selections.length, 2)
  assert.equal(layers.length, 2)
  assert.equal(layers[1][0].visible, false)

  offSelection()
  offLayers()
  assert.equal(intervals.activeCount(), 0, '退订最后一个监听必须停止定时器')
})

test('P2：注册前退订的暂存订阅被丢弃——不补挂、不启动定时器、不误并入相邻 surface', () => {
  const { bridge, intervals } = makeHarness()
  const dropped = []
  const off = bridge.onSelectionChange('target-id', (value) => dropped.push(value))
  off()
  off() // disposer 幂等

  // 另一个 surface 注册不得把 'target-id' 的暂存订阅并入。
  bridge.registerSurface(makeSurfaceRecord({ surfaceId: 'other-id' }))
  assert.equal(intervals.activeCount(), 0, 'token 不匹配的 registration 不得启动轮询')
  assert.deepEqual(dropped, [])

  bridge.registerSurface(makeSurfaceRecord({ surfaceId: 'target-id' }))
  assert.equal(intervals.activeCount(), 0, '已退订的暂存订阅不得在注册时复活')
  intervals.tick()
  assert.deepEqual(dropped, [])

  // 对照：注册后再订阅立即生效（轮询机制本身没坏）。
  bridge.onSelectionChange('target-id', (value) => dropped.push(value))
  assert.equal(intervals.activeCount(), 1)
  intervals.tick()
  assert.equal(dropped.length, 1)
})

test('P3：sessionId token 的暂存订阅在对应 surface 注册时并入；暂无选区也回调 null', () => {
  const { bridge, intervals } = makeHarness()
  const selection = []
  bridge.onSelectionChange('sess-token', (value) => selection.push(value))
  bridge.onLayersChange('sess-token', () => {})
  assert.equal(intervals.activeCount(), 0, 'sessionId token 未注册时同样只暂存')

  const record = makeSurfaceRecord({ surfaceId: 'sess-surface', sessionId: 'sess-token', selection: null, layers: [] })
  bridge.registerSurface(record)
  assert.equal(intervals.activeCount(), 2, 'sessionId token 的 pending 订阅也必须补挂')
  assert.deepEqual(selection, [null], '暂无选择也要回调 null，不能与订阅丢失混淆')
})

// ---------------------------------------------------------------------------
// P4: occlusion reported before registration
// ---------------------------------------------------------------------------

test('P4：注册前 setOverlayOccluded 暂存——注册后标志立即生效，末次上报覆盖先前值', () => {
  const { bridge } = makeHarness()
  assert.equal(bridge.setOverlayOccluded('late-occ', true), false, '未注册时返回 false：标志只排队、尚未应用')
  const record = makeSurfaceRecord({ surfaceId: 'late-occ' })
  bridge.registerSurface(record)
  assert.equal(record.occluded, true, '注册时必须采纳早到的遮挡标志')

  const anchor = [114, 30, 20]
  const pose = { headingDeg: 12, pitchDeg: -45, rangeM: 500, targetOffsetEnu: [0, 0, 0], fovDeg: 55 }
  assert.equal(bridge.setCameraPose('late-occ', anchor, pose), null, '无历史姿态时返回 null')
  assert.equal(record.calls.applyPose.length, 0, '遮挡期间不得直接 applyPose')
  assert.deepEqual(record.pendingPose, { anchorWgs84: anchor, pose })
  assert.equal(bridge.setOverlayOccluded('late-occ', false), true)
  assert.deepEqual(record.calls.applyPose, [{ anchorWgs84: anchor, pose }], '恢复可见时补同步暂存姿态')

  // 同一 token 多次上报：注册时以最后一次为准。
  bridge.setOverlayOccluded('late-occ-off', true)
  bridge.setOverlayOccluded('late-occ-off', false)
  const second = makeSurfaceRecord({ surfaceId: 'late-occ-off' })
  bridge.registerSurface(second)
  assert.equal(second.occluded, false, '后到的 false 必须覆盖先前的 true')
  assert.equal(bridge.setOverlayOccluded('late-occ-off', false), true)
  assert.equal(second.calls.applyPose.length, 0, '无 pendingPose 时恢复可见不得 applyPose')
})

// ---------------------------------------------------------------------------
// P5 / P6: disposal and timer sharing
// ---------------------------------------------------------------------------

test('P5：surface 销毁把活轮询迁入暂存——同 token 重注册后恢复轮询且 tick 不翻倍', () => {
  const { bridge, intervals } = makeHarness()
  const first = makeSurfaceRecord({ surfaceId: 'late-dispose' })
  const selections = []
  const layers = []
  bridge.onSelectionChange('late-dispose', (value) => selections.push(value))
  bridge.onLayersChange('late-dispose', (rows) => layers.push(rows))
  const disposeFirst = bridge.registerSurface(first)
  assert.equal(intervals.activeCount(), 2)
  assert.equal(selections.length, 1, '注册时补发过一次')
  assert.equal(first.polls.selection.listeners.size, 1)

  disposeFirst()
  assert.equal(intervals.activeCount(), 0, 'dispose 必须停掉旧 record 的定时器')
  assert.equal(intervals.cleared.length, 2)
  assert.equal(first.polls.selection.listeners.size, 0, '旧 record 不得残留监听')
  assert.equal(first.polls.layers.listeners.size, 0)

  const second = makeSurfaceRecord({ surfaceId: 'late-dispose' })
  second.selection = { kind: 'point', created_at: 9, ring: [[1, 2]] }
  second.layers = [{ id: 'l1', name: 'L1', visible: true }]
  bridge.registerSurface(second)
  assert.equal(intervals.activeCount(), 2, '重注册必须重启 selection / layers 两条轮询')
  assert.equal(second.polls.selection.listeners.size, 1, '活订阅必须迁移到新 record')
  assert.equal(second.polls.layers.listeners.size, 1)

  // Adoption re-delivers the current value exactly once, like P1.
  assert.equal(selections.length, 2)
  assert.deepEqual(selections[1], second.selection)
  assert.equal(layers.length, 2)
  assert.deepEqual(layers[1], [{ id: 'l1', name: 'L1', visible: true }])

  // One tick calls each listener once: the migrated subscription is not
  // duplicated across the pending and live tables.
  second.selection = { ...second.selection, created_at: 10 }
  second.layers = [{ ...second.layers[0], visible: false }]
  assert.equal(intervals.tick(), 2, '每个 kind 只有一个定时器')
  assert.equal(selections.length, 3, 'tick 不得翻倍回调')
  assert.equal(layers.length, 3)
  assert.equal(layers[2][0].visible, false)
})

test('P5b：已退订的轮询订阅不得随 dispose 迁移或重注册复活', () => {
  const { bridge, intervals } = makeHarness()
  const first = makeSurfaceRecord({ surfaceId: 'dead-poll' })
  const disposeFirst = bridge.registerSurface(first)
  const seen = []
  const off = bridge.onSelectionChange('dead-poll', (value) => seen.push(value))
  assert.equal(seen.length, 0, '在线订阅从下一次 tick 开始收（既有语义）')
  intervals.tick()
  assert.equal(seen.length, 1)
  off()
  assert.equal(intervals.activeCount(), 0, '退订最后一个监听必须停表')
  disposeFirst()

  bridge.registerSurface(makeSurfaceRecord({ surfaceId: 'dead-poll' }))
  assert.equal(intervals.activeCount(), 0, '已退订订阅不得随重注册复活')
  intervals.tick()
  assert.equal(seen.length, 1)
})

test('P6：暂存订阅与控制面订阅共用同一个定时器，退订互不影响', () => {
  const { bridge, intervals } = makeHarness()
  const record = makeSurfaceRecord({ surfaceId: 'shared-timer' })
  const early = []
  const late = []
  const offEarly = bridge.onSelectionChange('shared-timer', (value) => early.push(value))
  const dispose = bridge.registerSurface(record)
  bridge.onSelectionChange('shared-timer', (value) => late.push(value))
  assert.equal(intervals.activeCount(), 1, '同类订阅只允许一个定时器')
  assert.equal(early.length, 1)
  assert.equal(late.length, 0, '后加入的订阅从下一次 key 变化开始收（既有语义）')

  record.selection = { kind: 'point', created_at: 2, ring: [] }
  intervals.tick()
  assert.equal(early.length, 2)
  assert.equal(late.length, 1, '两个订阅共享同一次轮询结果')

  offEarly()
  assert.equal(intervals.activeCount(), 1, '仍有监听时保留定时器')
  dispose()
  assert.equal(intervals.activeCount(), 0)
})

// ---------------------------------------------------------------------------
// Structural wiring: registration adopts and disposal drops both queues
// ---------------------------------------------------------------------------

test('接线：extension-bridge 把 pending 轮询与遮挡标志纳入注册采纳和销毁清理', () => {
  const source = readRepoFile('src/client/scene/extension-bridge.js')
  assert.match(source, /pendingPollSubs/, '缺少注册前轮询订阅暂存')
  assert.match(source, /const adoptPendingPolls = \(record\)/, '缺少注册时的轮询采纳')
  assert.match(source, /adoptPendingPolls\(record\)/, 'registerSurface 必须调用 adoptPendingPolls')
  assert.match(source, /dropPendingPolls\(record\)/, 'dispose 必须清理轮询暂存')
  assert.match(source, /pendingOccluded/, '缺少注册前遮挡标志暂存')
  assert.match(source, /adoptPendingOccluded\(record\)/, 'registerSurface 必须调用 adoptPendingOccluded')
  assert.match(source, /dropPendingOccluded\(record\)/, 'dispose 必须清理遮挡标志暂存')
  // The repaired defect: subscribePoll must not drop a valid listener just
  // because its surface has not registered yet.
  assert.doesNotMatch(
    source,
    /record === null \|\| typeof listener !== 'function'/,
    'subscribePoll 不得再对未注册 surface 直接返回 noop',
  )
})
