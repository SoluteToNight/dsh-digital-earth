/**
 * v1.8 ViewerSurface extension wiring (Stage 1 / S1-T5 + S1-T2 completion).
 *
 * `scene/surface-extension.js` is the ONLY adapter between the panel and the
 * public surface contract (`extension-bridge.js:264-276`). The risky part is
 * shape translation: callers pass one object to `loadLayer(args)`, while the
 * panel's `loadTileset(url, name, source, options)` takes positional arguments.
 * A middle layer that forwards the object straight into `loadTileset` would hit
 * `url.split('/')` on `undefined` and throw, so the four-argument shape is
 * asserted exactly (one call, same values) instead of "some call happened".
 *
 * Section B pins the thin ViewerSurface wiring: hook before `return`, overlay
 * host right after the globe, `getSelection` on the command bridge and the
 * surface props on the right stack.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import * as Cesium from '../vendor/cesium/index.js'
import ReactStub from './helpers/react-stub.mjs'
import { makeCameraScenario } from './helpers/camera-fixture.mjs'
import { readRepoFile } from './helpers/source.mjs'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const { buildSurfaceDeps, useViewerSurfaceExtension } = await import('../src/client/scene/surface-extension.js')
const { defaultExtensionBridge } = await import('../src/client/scene/extension-bridge.js')

const ANCHOR = Object.freeze([116.3913, 39.9075, 50])
const POSE = Object.freeze({ headingDeg: 90, pitchDeg: -45, rangeM: 1000, targetOffsetEnu: Object.freeze([0, 0, 0]), fovDeg: 60 })

/** Panels handles plus call recorders; overrides replace individual handles. */
function makeHandles(overrides = {}) {
  const calls = { flyToLayer: [], flyToView: [], setLayerVisible: [], loadTileset: [] }
  const handles = {
    sessionId: 'session-7',
    docked: true,
    getCesium: () => Cesium,
    getViewer: () => null,
    getLayers: () => [],
    getSelection: () => null,
    flyToLayer: (id) => {
      calls.flyToLayer.push(id)
    },
    flyToView: (view) => {
      calls.flyToView.push(view)
    },
    setLayerVisible: (id, visible) => {
      calls.setLayerVisible.push({ id, visible })
    },
    loadTileset: (...args) => {
      calls.loadTileset.push(args)
      return { id: 'loaded' }
    },
    ...overrides,
  }
  return { handles, calls }
}

test('buildSurfaceDeps：sessionId/docked 透传，readPose/applyPose 委托真实 Cesium 相机', () => {
  const { camera } = makeCameraScenario()
  let cesiumReads = 0
  const { handles } = makeHandles({
    getCesium: () => {
      cesiumReads += 1
      return Cesium
    },
    getViewer: () => ({ camera }),
  })
  const deps = buildSurfaceDeps(handles)
  assert.equal(deps.sessionId, 'session-7')
  assert.equal(deps.docked, true)

  // applyPose drives the camera and reads it back through camera-pose.js.
  const applied = deps.applyPose(ANCHOR, POSE)
  assert.ok(applied, 'applyPose 应返回回读姿态')
  assert.ok(Math.abs(applied.headingDeg - POSE.headingDeg) < 1e-4, `heading 往返误差过大：${applied.headingDeg}`)
  assert.ok(Math.abs(applied.pitchDeg - POSE.pitchDeg) < 1e-4, `pitch 往返误差过大：${applied.pitchDeg}`)
  assert.ok(Math.abs(applied.rangeM - POSE.rangeM) < 1e-3, `range 往返误差过大：${applied.rangeM}`)
  assert.ok(Cesium.Matrix4.equals(camera.transform, Cesium.Matrix4.IDENTITY), 'applyPose 后必须解除相机帧锁定')

  const read = deps.readPose(ANCHOR)
  assert.ok(read)
  assert.ok(Math.abs(read.headingDeg - POSE.headingDeg) < 1e-4)
  assert.ok(cesiumReads >= 2, 'readPose/applyPose 必须即时读取 getCesium()，不能缓存渲染期快照')

  // Cesium not booted yet: both delegates must collapse to null, not throw.
  const cold = buildSurfaceDeps(makeHandles().handles)
  assert.equal(cold.readPose(ANCHOR), null)
  assert.equal(cold.applyPose(ANCHOR, POSE), null)
})

test('buildSurfaceDeps.getLayers：只保留 id/name/visible，绝不外泄 tileset 等内部字段', () => {
  const rows = [
    { id: 'a', name: 'Alpha', visible: true, tileset: { root: {} }, url: 'https://h/a/tileset.json', source: { kind: 'remote' } },
    { id: 'b', name: 'Beta', visible: false, tileset: null },
  ]
  const deps = buildSurfaceDeps(makeHandles({ getLayers: () => rows }).handles)
  const views = deps.getLayers()
  assert.deepEqual(views, [
    { id: 'a', name: 'Alpha', visible: true },
    { id: 'b', name: 'Beta', visible: false },
  ])
  assert.deepEqual(Object.keys(views[0]).sort(), ['id', 'name', 'visible'])

  // A null layer list from the panel is an empty list, never a crash.
  assert.deepEqual(buildSurfaceDeps(makeHandles({ getLayers: () => null }).handles).getLayers(), [])
})

test('buildSurfaceDeps refs 形式：面板 refs 惰性读取，缺少 getter 时保持同一契约', () => {
  const { camera } = makeCameraScenario()
  const viewerRef = { current: null }
  const cesiumRef = { current: null }
  const layersRef = { current: [{ id: 'a', name: 'Alpha', visible: true, tileset: {} }] }
  const waiters = []
  const deps = buildSurfaceDeps({
    sessionId: 'session-ref',
    docked: false,
    viewerRef,
    cesiumRef,
    layersRef,
    getSelection: () => null,
    flyToLayer: () => true,
    setLayerVisible: () => {},
    loadTileset: () => null,
    subscribeViewerReady: (callback) => {
      waiters.push(callback)
      return () => {}
    },
  })

  // Cold refs: same null collapse as the getter form.
  assert.equal(deps.readPose(ANCHOR), null)
  assert.deepEqual(deps.getLayers(), [{ id: 'a', name: 'Alpha', visible: true }])

  // Mutating `.current` later must be observed without re-registering handles.
  cesiumRef.current = Cesium
  viewerRef.current = { camera }
  assert.ok(deps.applyPose(ANCHOR, POSE))
  const pose = deps.readPose(ANCHOR)
  assert.ok(Math.abs(pose.headingDeg - POSE.headingDeg) < 1e-4, `heading 往返误差过大：${pose.headingDeg}`)

  // The viewer-ready signal still gates the moveEnd subscription.
  const listeners = new Set()
  const moveEnd = {
    addEventListener: (callback) => listeners.add(callback),
    removeEventListener: (callback) => listeners.delete(callback),
  }
  viewerRef.current = null
  const off = deps.onCameraMove(() => {})
  assert.equal(listeners.size, 0, 'boot 前只排队等待，不挂 moveEnd')
  viewerRef.current = { camera: { moveEnd } }
  for (const callback of waiters) callback()
  assert.equal(listeners.size, 1, 'ready 后补挂唯一一个 moveEnd')
  off()
  assert.equal(listeners.size, 0)
})

test('buildSurfaceDeps.getSelection：缺省与显式 null 都返回 null，真实选择原样通过', () => {
  assert.equal(buildSurfaceDeps(makeHandles().handles).getSelection(), null)
  assert.equal(buildSurfaceDeps(makeHandles({ getSelection: () => undefined }).handles).getSelection(), null)
  const selection = { kind: 'point', lon: 116.39, lat: 39.9, height: 0 }
  assert.equal(buildSurfaceDeps(makeHandles({ getSelection: () => selection }).handles).getSelection(), selection)
})

test('buildSurfaceDeps.flyTo：layerId / view / 都不给 三条路径互斥', () => {
  const { handles, calls } = makeHandles()
  const deps = buildSurfaceDeps(handles)

  assert.equal(deps.flyTo({ layerId: 'layer-1' }), null)
  assert.deepEqual(calls.flyToLayer, ['layer-1'])
  assert.deepEqual(calls.flyToView, [])

  // The layerId branch keeps the flight verdict instead of folding it away:
  // `true` flown / `false` refused must both survive, so a caller can fall back
  // when the panel could not fly (no viewer, unknown layer, Cesium threw).
  assert.equal(buildSurfaceDeps(makeHandles({ flyToLayer: () => true }).handles).flyTo({ layerId: 'layer-1' }), true)
  assert.equal(buildSurfaceDeps(makeHandles({ flyToLayer: () => false }).handles).flyTo({ layerId: 'layer-1' }), false)
  // Only an undefined handler result is folded: panel handlers that predate the
  // boolean contract still collapse to null here.
  assert.equal(buildSurfaceDeps(makeHandles({ flyToLayer: () => undefined }).handles).flyTo({ layerId: 'layer-1' }), null)

  const view = { lon: 116.39, lat: 39.9, height: 500 }
  assert.equal(deps.flyTo({ view }), null)
  assert.deepEqual(calls.flyToView, [view])
  assert.deepEqual(calls.flyToLayer, ['layer-1'])

  assert.equal(deps.flyTo({}), null)
  assert.equal(deps.flyTo(null), null)
  assert.deepEqual(calls.flyToLayer, ['layer-1'])
  assert.deepEqual(calls.flyToView, [view])
})

test('buildSurfaceDeps.flyTo 裸坐标：Stage 2 的 flyArgs 直接当视角，缺省 height/heading/pitch 补齐', () => {
  const { handles, calls } = makeHandles()
  const deps = buildSurfaceDeps(handles)

  // ① 裸坐标（`runCommand('fly', flyArgs)` 的形状）必须被当成视角，而不是静默丢弃：
  //    Stage 2 规范 :112 字面实现为 flyTo(sessionId, flyArgs)，正是这个形状。
  const flyArgs = { lon: 114.3, lat: 30.5, height: 500, heading: 10, pitch: -20 }
  assert.equal(deps.flyTo(flyArgs), null, 'flyToView 返回 undefined 时折叠为 null')
  assert.deepEqual(calls.flyToLayer, [], '裸坐标不得触发图层飞行')
  assert.deepEqual(calls.flyToView, [{ lon: 114.3, lat: 30.5, height: 500, heading: 10, pitch: -20 }])
  assert.deepEqual(
    Object.keys(calls.flyToView[0]).sort(),
    ['heading', 'height', 'lat', 'lon', 'pitch'],
    '必须构造 bookmark 形状的新对象，不得把 args 原样透传',
  )

  // ② 返回值就是 flyToView 的结果：false 不能被 `?? null` 吞掉。
  assert.equal(buildSurfaceDeps(makeHandles({ flyToView: () => false }).handles).flyTo(flyArgs), false)
  assert.equal(buildSurfaceDeps(makeHandles({ flyToView: () => true }).handles).flyTo(flyArgs), true)

  // ③ 缺省值与 fly 命令的 clamp 默认一致：height 1500 / heading 0 / pitch -45。
  assert.equal(deps.flyTo({ lon: 116.39, lat: 39.9 }), null)
  assert.deepEqual(calls.flyToView[1], { lon: 116.39, lat: 39.9, height: 1500, heading: 0, pitch: -45 })

  // ④ 非法形状仍返回 null 且零新增调用（字符串坐标不参与 Number 强制转换）。
  const before = calls.flyToView.length
  for (const bad of [{ lon: 114 }, { lat: 30 }, { lon: '114', lat: '30' }, {}, null, undefined, 42]) {
    assert.equal(deps.flyTo(bad), null, `${JSON.stringify(bad)} 应返回 null`)
  }
  assert.equal(calls.flyToView.length, before, '非法形状必须零调用 flyToView')
  assert.deepEqual(calls.flyToLayer, [])

  // ⑤ 优先级不变：layerId → view → 裸坐标。
  assert.equal(deps.flyTo({ layerId: 'layer-1', lon: 114, lat: 30 }), null)
  assert.deepEqual(calls.flyToLayer, ['layer-1'])
  const wrapped = { lon: 1, lat: 2, height: 3, heading: 4, pitch: -5 }
  assert.equal(deps.flyTo({ view: wrapped, lon: 114, lat: 30 }), null)
  assert.equal(calls.flyToView.length, before + 1)
  assert.deepEqual(calls.flyToView[calls.flyToView.length - 1], wrapped, 'view 包裹优先于裸坐标')
})

test('buildSurfaceDeps.setLayerVisible：先 id 后大小写无关 name，未命中返回 null 且零调用', () => {
  const rows = [
    { id: 'layer-1', name: 'Alpha', visible: true, tileset: {} },
    { id: 'layer-2', name: 'Beta', visible: false, tileset: {} },
  ]
  const { handles, calls } = makeHandles({ getLayers: () => rows })
  const deps = buildSurfaceDeps(handles)

  assert.deepEqual(deps.setLayerVisible('layer-1', true), { id: 'layer-1', visible: true })
  assert.deepEqual(calls.setLayerVisible, [{ id: 'layer-1', visible: true }])

  assert.deepEqual(deps.setLayerVisible('beta', true), { id: 'layer-2', visible: true })
  assert.deepEqual(deps.setLayerVisible('ALPHA', false), { id: 'layer-1', visible: false })
  assert.deepEqual(calls.setLayerVisible, [
    { id: 'layer-1', visible: true },
    { id: 'layer-2', visible: true },
    { id: 'layer-1', visible: false },
  ])

  assert.equal(deps.setLayerVisible('missing', true), null)
  assert.equal(deps.setLayerVisible('', true), null)
  assert.equal(deps.setLayerVisible(null, true), null)
  assert.equal(calls.setLayerVisible.length, 3)
})

test('buildSurfaceDeps.onCameraMove：订阅 moveEnd 并返回退订器；无相机会话返回 noop', () => {
  const listeners = new Set()
  const moveEnd = {
    addEventListener: (callback) => listeners.add(callback),
    removeEventListener: (callback) => listeners.delete(callback),
  }
  const deps = buildSurfaceDeps(makeHandles({ getViewer: () => ({ camera: { moveEnd } }) }).handles)
  let moves = 0
  const dispose = deps.onCameraMove(() => {
    moves += 1
  })
  assert.equal(listeners.size, 1, '必须把回调订阅到 viewer.camera.moveEnd')
  for (const callback of [...listeners]) callback()
  assert.equal(moves, 1)
  assert.equal(typeof dispose, 'function')
  dispose()
  assert.equal(listeners.size, 0, 'disposer 必须退订同一个回调')

  // Viewer/camera not ready yet: a noop disposer, never a throw.
  for (const viewer of [null, {}, { camera: {} }]) {
    const noop = buildSurfaceDeps(makeHandles({ getViewer: () => viewer }).handles).onCameraMove(() => {})
    assert.equal(typeof noop, 'function')
    assert.doesNotThrow(noop)
  }
})

test('loadLayer 形状：对象参数只适配一次，四参位置实参直达 loadTileset（审读意见 1）', () => {
  const { handles, calls } = makeHandles()
  const deps = buildSurfaceDeps(handles)

  const result = deps.loadLayer({ url: 'https://h/t/tileset.json', name: 'A', source: { kind: 'remote' }, fly: false })
  assert.equal(calls.loadTileset.length, 1, '一次 loadLayer 只能产生一次 loadTileset 调用')
  assert.deepEqual(
    calls.loadTileset[0],
    ['https://h/t/tileset.json', 'A', { kind: 'remote' }, { fly: false }],
    'loadTileset 必须以 (url, name, source, { fly }) 四参形式被调用',
  )
  assert.deepEqual(result, { id: 'loaded' })

  // Defaults: missing name => '', missing source => null, fly defaults to true.
  deps.loadLayer({ url: 'https://h/t/tileset.json' })
  assert.deepEqual(calls.loadTileset[1], ['https://h/t/tileset.json', '', null, { fly: true }])

  // The exact bug this guards: an empty/missing URL handed to `url.split('/')`.
  for (const bad of [{}, { url: '' }, { url: 42 }, null, undefined]) {
    assert.equal(deps.loadLayer(bad), null, `${JSON.stringify(bad)} 应返回 null`)
  }
  assert.equal(calls.loadTileset.length, 2, '非法参数必须零调用 loadTileset')
})

test('useViewerSurfaceExtension 已导出并由 buildSurfaceDeps 组装注册依赖', () => {
  assert.equal(typeof useViewerSurfaceExtension, 'function')
  // The React stub resolves hooks synchronously, so the hook returns the stable id.
  const surfaceId = useViewerSurfaceExtension(makeHandles().handles)
  assert.match(surfaceId, /^mv-surface-\d+$/)
})

test('useViewerSurfaceExtension：effect 真实注册 surface，readPose 走真实相机且代理读取最新 handles', () => {
  const { camera } = makeCameraScenario()
  const selection = { kind: 'point', lon: 116.39, lat: 39.9, height: 0 }
  let layerRows = [
    { id: 'layer-1', name: 'Alpha', visible: true, tileset: { root: {} }, url: 'https://h/a/tileset.json' },
  ]

  // Probe only `Cartesian3.fromDegrees` so the anchor handed to `readPose` is
  // observable; every other member is the real vendor implementation and the
  // camera stays a real `Cesium.Camera` (the stub's noop `useEffect` otherwise
  // means this hook registers nothing and the assertions below would be vacuous).
  const anchorReads = []
  const cesiumProbe = {
    Cartesian3: Object.assign(
      function Cartesian3Probe(...args) {
        return new Cesium.Cartesian3(...args)
      },
      {
        fromDegrees: (lon, lat, height) => {
          anchorReads.push([lon, lat, height])
          return Cesium.Cartesian3.fromDegrees(lon, lat, height)
        },
        magnitude: Cesium.Cartesian3.magnitude,
        normalize: Cesium.Cartesian3.normalize,
      },
    ),
    Transforms: Cesium.Transforms,
    Matrix4: Cesium.Matrix4,
    HeadingPitchRange: Cesium.HeadingPitchRange,
  }

  const { handles } = makeHandles({
    getCesium: () => cesiumProbe,
    getViewer: () => ({ camera }),
    getLayers: () => layerRows,
    getSelection: () => selection,
  })

  const effects = []
  const originalUseEffect = ReactStub.useEffect
  ReactStub.useEffect = (factory) => {
    effects.push(factory())
  }
  let surfaceId = null
  try {
    surfaceId = useViewerSurfaceExtension(handles)
    assert.match(surfaceId, /^mv-surface-\d+$/)
    assert.equal(effects.length, 1, 'surface 注册必须发生在 effect 内')

    const record = defaultExtensionBridge.resolveSurface(surfaceId)
    assert.ok(record !== null, 'resolveSurface 必须拿到 effect 注册的 surface')
    assert.equal(record.surfaceId, surfaceId)
    assert.equal(record.sessionId, 'session-7')
    assert.equal(record.docked, true)

    // getLayers 只放行 id/name/visible，且行来自 handles。
    assert.deepEqual(record.getLayers(), [{ id: 'layer-1', name: 'Alpha', visible: true }])
    assert.deepEqual(Object.keys(record.getLayers()[0]).sort(), ['id', 'name', 'visible'])

    // 动态代理：注册后替换 getLayers 闭包的返回值，record 必须看到新行，
    // 证明代理在调用时重新执行 handles 的闭包（经 depsRef.current），
    // 而不是把注册那一刻的图层行快照下来。
    layerRows = [{ id: 'layer-2', name: 'Beta', visible: false }]
    assert.deepEqual(record.getLayers(), [{ id: 'layer-2', name: 'Beta', visible: false }])

    // 选择对象按引用透传，不做序列化拷贝。
    assert.equal(record.getSelection(), selection)

    // readPose 走真实 Cesium 相机：applyPose 后按同一 anchor 回读，
    // 且 fromDegrees 收到的正是调用方传入的 anchor。
    assert.ok(record.applyPose(ANCHOR, POSE), 'applyPose 必须驱动真实相机')
    anchorReads.length = 0
    const pose = record.readPose(ANCHOR)
    assert.ok(pose, 'readPose 必须经真实相机返回姿态')
    assert.ok(Math.abs(pose.headingDeg - POSE.headingDeg) < 1e-4, `heading 往返误差过大：${pose.headingDeg}`)
    assert.ok(Math.abs(pose.pitchDeg - POSE.pitchDeg) < 1e-4, `pitch 往返误差过大：${pose.pitchDeg}`)
    assert.ok(Math.abs(pose.rangeM - POSE.rangeM) < 1e-3, `range 往返误差过大：${pose.rangeM}`)
    assert.deepEqual(anchorReads[0], ANCHOR, 'readPose 必须把调用方的 anchor 交给相机数学')

    // effect 返回的清理函数注销 surface。
    effects[0]()
    assert.equal(defaultExtensionBridge.resolveSurface(surfaceId), null, '清理函数必须注销 surface')
  } finally {
    ReactStub.useEffect = originalUseEffect
    for (const dispose of effects) {
      if (typeof dispose === 'function') dispose()
    }
  }
})

test('接线：ViewerSurface 在 return 前调用 hook，覆盖层紧跟画布，桥与右栈拿到真实值', () => {
  const source = readRepoFile('src/client/viewer/ViewerSurface.js')
  assert.match(source, /import \{ useViewerSurfaceExtension \} from '\.\.\/scene\/surface-extension\.js'/)
  assert.match(source, /import \{ CanvasOverlayHost \} from '\.\.\/ui\/extension-slots\.js'/)
  assert.match(source, /useViewerSurfaceExtension\(/)
  assert.match(source, /getSelection: peekLiveSelection/)
  assert.match(source, /h\(CanvasOverlayHost, \{ key: 'ext-overlay'/)

  const hookAt = source.indexOf('useViewerSurfaceExtension({')
  const returnAt = source.indexOf('return h(')
  assert.ok(hookAt > 0, '缺少 useViewerSurfaceExtension 调用')
  assert.ok(returnAt > hookAt, 'hook 必须在组件 return 之前无条件调用')

  // ① createCommandBridge 依赖对象内必须出现 getSelection（S1-T2 的真实注入）。
  const bridgeAt = source.indexOf('const commandBridge = createCommandBridge(')
  assert.ok(bridgeAt > 0)
  const bridgeEnd = source.indexOf('})', bridgeAt)
  const bridgeBlock = source.slice(bridgeAt, bridgeEnd)
  assert.match(bridgeBlock, /getSelection:/, '命令桥必须收到 getSelection 依赖')

  // ② RightStack 调用块内必须透传 surfaceId（→ ToolsPanel → ToolsExtensionHost）。
  const stackAt = source.indexOf('h(RightStack, {')
  assert.ok(stackAt > 0)
  const stackEnd = source.indexOf('}),', stackAt)
  const stackBlock = source.slice(stackAt, stackEnd)
  for (const prop of ['surfaceId', 'sessionId', 'docked']) {
    assert.match(stackBlock, new RegExp(`\\b${prop}\\b`), `RightStack 缺少 ${prop}`)
  }

  // ③ DOM 顺序：CanvasOverlayHost 紧跟 mv-globe（同 z-index 下的层叠顺序）。
  const globeAt = source.indexOf("h('div', { key: 'globe', ref: globeRef, className: 'mv-globe' })")
  const overlayAt = source.indexOf("h(CanvasOverlayHost, { key: 'ext-overlay'")
  assert.ok(globeAt > 0 && overlayAt > globeAt, '覆盖层宿主必须紧跟 mv-globe 之后')
  assert.ok(!source.slice(globeAt, overlayAt).includes("\n        h('div'"), '画布与覆盖层之间不得插入其它 div')

  // ④ 适配层只有 loadLayer 一处做对象→位置参数转换，且是四参形式。
  const deps = readRepoFile('src/client/scene/surface-extension.js')
  assert.match(
    deps,
    /return loadTileset\(url, typeof args\.name === 'string' \? args\.name : '', args\.source \?\? null, \{ fly: args\.fly !== false \}\)/,
    'loadTileset 必须以四参形式调用',
  )
  assert.doesNotMatch(deps, /loadLayer: \(args\) => loadTileset\(args\)/, '不得把对象直接喂给位置参数')
  assert.doesNotMatch(deps, /\bctx\b/, '适配层不得接触 Cordis 上下文')

  // ⑤ 行数：v152 口径（结尾换行不计）内部上限 2895，外部 2930。
  const lines = source.endsWith('\n') ? source.split('\n').length - 1 : source.split('\n').length
  assert.ok(lines <= 2895, `ViewerSurface 行数 ${lines} 超过本阶段内部上限 2895`)

  // ⑥ flyToLayer 必须回报飞行结论，而不是裸调用后隐式返回 undefined：
  //    公开 seam 的两个分支（{layerId} 与裸相机）必须是同一个布尔契约，
  //    否则「未 boot / 图层不存在 / Cesium 抛错」的 false 会被调用方误判成功。
  const flyAt = source.indexOf('function flyToLayer(id)')
  const nextAt = source.indexOf('function persistOverlays', flyAt)
  assert.ok(flyAt > 0 && nextAt > flyAt, '缺少 flyToLayer 定义或其后的 persistOverlays 边界')
  const flyBlock = source.slice(flyAt, nextAt)
  assert.match(flyBlock, /if \(!layer \|\| !viewer\) return false/, '图层或相机缺失时必须 return false')
  assert.match(flyBlock, /try \{[\s\S]*viewer\.flyTo\([\s\S]*\n\s*return true/, '投送成功后必须 return true，且抛错不越过边界')
})