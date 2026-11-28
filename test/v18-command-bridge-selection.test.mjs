/**
 * v1.8 Stage 1 (`S1-T2`) — `get_selection` in the panel command dispatcher.
 *
 * The Host extension service asks the page for the committed selection, so the
 * dispatcher must answer with a JSON-safe WGS84 document instead of the live
 * Cesium object. These tests pin every shape `selection-tools.js` can commit:
 * no ground geometry (null / screen / objects), a point pick, the four ground
 * rings (the real marquee kind is `rectangle`), ring closure, the ISO
 * `created_at` → millisecond `capturedAt` normalization, and the promise that
 * Cesium `positions` never leave the panel.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createCommandBridge } from '../src/client/scene/command-bridge.js'
import { makeCommandBridgeDeps } from './helpers/command-bridge-fixture.mjs'

const ISO = '2026-11-25T08:00:00.000Z'
const ISO_MS = Date.parse(ISO)

/** Exact shape selection-tools.js commits for a drag selection (kind `rectangle`). */
const RECT_RING = [
  [113.1, 31.0],
  [113.2, 31.0],
  [113.2, 31.1],
  [113.1, 31.1],
  [113.1, 31.0],
]

function bridgeFor(selection, overrides) {
  return createCommandBridge(makeCommandBridgeDeps({ selection, overrides }))
}

function runSelection(selection, overrides) {
  return bridgeFor(selection, overrides).runCommand('get_selection')
}

/** `positions` holds Cesium instances; the result must stay serializable. */
function assertNoPositions(result) {
  assert.equal(JSON.stringify(result).includes('positions'), false)
}

test('无地面几何：null / screen / objects / 非对象都返回 no_ground_geometry', async () => {
  const inputs = [
    null,
    { kind: 'screen', requested_kind: 'rectangle', created_at: ISO },
    { kind: 'objects', rows: [{ id: 'a' }], created_at: ISO },
    42,
    'point',
    [],
  ]
  for (const selection of inputs) {
    const result = await runSelection(selection)
    assert.deepEqual(result, { ok: true, selection: null, reason: 'no_ground_geometry' })
    assertNoPositions(result)
  }

  // peekSelection returns undefined when no selection session exists.
  const undefinedReturn = await runSelection(null, { getSelection: () => undefined })
  assert.deepEqual(undefinedReturn, { ok: true, selection: null, reason: 'no_ground_geometry' })
})

test('点选：point + pick_lonlat 契约，created_at 的 ISO 字符串归一化为毫秒', async () => {
  const result = await runSelection({
    kind: 'point',
    lon: 113.13,
    lat: 31.02,
    height: 42,
    point: [113.13, 31.02],
    created_at: ISO,
    positions: [{ x: 1, y: 2, z: 3 }],
  })
  assert.deepEqual(result, {
    ok: true,
    selection: {
      mode: 'point',
      polygon_wgs84: null,
      pick_lonlat: [113.13, 31.02, 42],
      capturedAt: ISO_MS,
    },
  })
  assertNoPositions(result)
})

test('点选高程：非有限数记 null，lon/lat/height 缺失时回退 sel.point', async () => {
  const noHeight = await runSelection({ kind: 'point', lon: 1, lat: 2, height: null, created_at: ISO })
  assert.deepEqual(noHeight.selection.pick_lonlat, [1, 2, null])

  const fromPoint = await runSelection({ kind: 'point', point: [113.5, 30.5, 88], created_at: ISO })
  assert.deepEqual(fromPoint.selection.pick_lonlat, [113.5, 30.5, 88])

  const flatPoint = await runSelection({ kind: 'point', point: [113.5, 30.5], created_at: ISO })
  assert.deepEqual(flatPoint.selection.pick_lonlat, [113.5, 30.5, null])
})

test('真实矩形框选（kind=rectangle）统一输出 mode=box 的闭合多边形', async () => {
  const result = await runSelection({
    kind: 'rectangle',
    ring: RECT_RING.map(([lon, lat]) => [lon, lat, 128]),
    created_at: ISO_MS,
    positions: [{ x: 1 }],
  })
  assert.deepEqual(result, {
    ok: true,
    selection: {
      mode: 'box',
      polygon_wgs84: { type: 'Polygon', coordinates: [RECT_RING] },
      pick_lonlat: null,
      capturedAt: ISO_MS,
    },
  })
  assertNoPositions(result)
  // Extra ring components (altitude) are dropped: GeoJSON positions are 2D.
  assert.equal(result.selection.polygon_wgs84.coordinates[0].every((point) => point.length === 2), true)
})

test('box/lasso/vision/area 保留各自 mode，未闭合 ring 自动补首点', async () => {
  const open = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  for (const kind of ['box', 'lasso', 'vision', 'area']) {
    const result = await runSelection({ kind, ring: open.map((point) => point.slice()), created_at: ISO })
    assert.equal(result.selection.mode, kind)
    assert.deepEqual(result.selection.polygon_wgs84.coordinates[0], [...open, [0, 0]])
    assert.equal(result.selection.pick_lonlat, null)
    assert.equal(result.selection.capturedAt, ISO_MS)
    assertNoPositions(result)
  }
})

test('已闭合 ring 不重复补点；缺 ring 时回退 polygon.coordinates[0]', async () => {
  const closed = await runSelection({ kind: 'lasso', ring: RECT_RING, created_at: ISO })
  assert.deepEqual(closed.selection.polygon_wgs84.coordinates[0], RECT_RING)

  const fromPolygon = await runSelection({
    kind: 'vision',
    polygon: { type: 'Polygon', coordinates: [RECT_RING] },
    created_at: ISO,
  })
  assert.equal(fromPolygon.selection.mode, 'vision')
  assert.deepEqual(fromPolygon.selection.polygon_wgs84.coordinates[0], RECT_RING)
})

test('非有限坐标 / 环太短 / 畸形点 / 未知 kind 都返回 invalid_selection', async () => {
  const cases = [
    { kind: 'area', ring: [[0, 0], [Number.POSITIVE_INFINITY, 0], [1, 1], [0, 1], [0, 0]] },
    { kind: 'box', ring: [[0, 0], [1, 1]] },
    { kind: 'rectangle', ring: [[0, 0], 'bad', [1, 1], [0, 1], [0, 0]] },
    { kind: 'point', lon: Number.NaN, lat: 30 },
    { kind: 'point', lon: 120 },
    { kind: 'unknown-shape', ring: RECT_RING },
  ]
  for (const selection of cases) {
    const result = await runSelection({ ...selection, created_at: ISO })
    assert.deepEqual(result, { ok: true, selection: null, reason: 'invalid_selection' })
    assertNoPositions(result)
  }
})

test('capturedAt：数字取整，ISO 解析为毫秒，无法解析时回退当前时间', async () => {
  const rounded = await runSelection({ kind: 'point', lon: 1, lat: 2, created_at: 1764000000000.6 })
  assert.equal(rounded.selection.capturedAt, 1764000000001)

  const parsed = await runSelection({ kind: 'point', lon: 1, lat: 2, created_at: ISO })
  assert.equal(parsed.selection.capturedAt, ISO_MS)

  const before = Date.now()
  const fallback = await runSelection({ kind: 'point', lon: 1, lat: 2, created_at: 'not-a-date' })
  const after = Date.now()
  assert.equal(Number.isFinite(fallback.selection.capturedAt), true)
  assert.ok(fallback.selection.capturedAt >= before && fallback.selection.capturedAt <= after)
})

test('缺少 getSelection 依赖：不抛错，按无地面几何处理', async () => {
  const bridge = createCommandBridge(
    makeCommandBridgeDeps({ selection: { kind: 'point', lon: 1, lat: 2 }, overrides: { getSelection: undefined } }),
  )
  assert.deepEqual(await bridge.runCommand('get_selection'), {
    ok: true,
    selection: null,
    reason: 'no_ground_geometry',
  })
})

// ---------------------------------------------------------------------------
// `load` layer naming (S1-2)
//
// The extension service calls `runCommand(sessionId, 'load', { path, name })`,
// so `args.name` must survive the last hop and become the layer's display name.
// `name` is display-only: URL resolution, the local/remote source derivation and
// the `{ loaded, layer, view, layers_count }` reply stay exactly as before.
// ---------------------------------------------------------------------------

const TILES_BASE = '/api/3dviewer/tiles'

/** Bridge whose panel-side resolver/loader are stubs that record every call. */
function makeLoadBridge({ layers = [] } = {}) {
  const calls = []
  const deps = makeCommandBridgeDeps({
    overrides: {
      getMeta: () => ({ tilesBase: TILES_BASE }),
      getLayers: () => layers,
      message: (error) => String(error?.message ?? error),
      localPathToUrl: async (localPath) => `${TILES_BASE}/token/${localPath.split('/').filter(Boolean).pop()}`,
      loadTileset: async (url, label, source) => {
        calls.push({ url, label, source })
        const layer = { id: `L${calls.length}`, name: label, url }
        layers.push(layer)
        return layer
      },
      collectSceneStatus: async () => ({ view: { lon: 113.13, lat: 31.02, height: 900 } }),
      redactUrl: (value) => value,
    },
  })
  return { bridge: createCommandBridge(deps), calls }
}

test('load 命名：path+name / url+name 都按 name 命名图层，url 与 source 仍由 path/url 决定', async () => {
  const { bridge, calls } = makeLoadBridge()

  const named = await bridge.runCommand('load', { path: 'E:/tiles/a/tileset.json', name: 'MyLayer' })
  assert.equal(calls[0].label, 'MyLayer')
  assert.equal(calls[0].url, `${TILES_BASE}/token/tileset.json`)
  assert.deepEqual(calls[0].source, { kind: 'local', path: 'E:/tiles/a/tileset.json' })
  assert.deepEqual(named, {
    loaded: true,
    layer: { id: 'L1', name: 'MyLayer', url: `${TILES_BASE}/token/tileset.json` },
    view: { lon: 113.13, lat: 31.02, height: 900 },
    layers_count: 1,
  })

  const remote = await bridge.runCommand('load', {
    url: 'https://example.test/tiles/tileset.json',
    name: '  NamedRemote  ',
  })
  assert.equal(calls[1].label, 'NamedRemote')
  assert.deepEqual(calls[1].source, { kind: 'remote', url: 'https://example.test/tiles/tileset.json' })
  assert.equal(remote.layer.name, 'NamedRemote')
  assert.equal(remote.layers_count, 2)
})

test('load 命名：只有 path 时仍取路径末两段，空白 name 回退路径名，URL-only 保持 undefined', async () => {
  const { bridge, calls } = makeLoadBridge()

  const plain = await bridge.runCommand('load', { path: 'E:/tiles/a/tileset.json' })
  assert.equal(calls[0].label, 'a/tileset.json')
  assert.equal(plain.layer.name, 'a/tileset.json')

  const blank = await bridge.runCommand('load', { path: 'E:/tiles/b/tileset.json', name: '   ' })
  assert.equal(calls[1].label, 'b/tileset.json')
  assert.equal(blank.layer.name, 'b/tileset.json')

  const nonString = await bridge.runCommand('load', { path: 'E:/tiles/c/tileset.json', name: 42 })
  assert.equal(calls[2].label, 'c/tileset.json')

  // URL-only loads hand `undefined` over so loadTileset derives its own label.
  const urlOnly = await bridge.runCommand('load', { url: 'https://example.test/tiles/x/tileset.json' })
  assert.equal(calls[3].label, undefined)
  assert.equal(urlOnly.layer.name, undefined)
  assert.deepEqual(calls[3].source, { kind: 'remote', url: 'https://example.test/tiles/x/tileset.json' })
})

test('load 命名：name 不改变既有错误路径（缺 url/path、目录未授权）', async () => {
  const { bridge, calls } = makeLoadBridge()

  await assert.rejects(bridge.runCommand('load', { name: 'MyLayer' }), /agent\.missingUrl/)
  assert.equal(calls.length, 0)

  const denied = createCommandBridge(
    makeCommandBridgeDeps({
      overrides: {
        getMeta: () => ({ tilesBase: TILES_BASE }),
        getLayers: () => [],
        message: (error) => String(error?.message ?? error),
        localPathToUrl: async () => {
          throw new Error('outside allowlist')
        },
      },
    }),
  )
  await assert.rejects(
    denied.runCommand('load', { path: 'E:/outside/tileset.json', name: 'MyLayer' }),
    /agent\.dirDenied/,
  )
})

test('返回值只含约定键：不复制 sel 的 frame/heightRange/positions', async () => {
  const result = await runSelection({
    kind: 'point',
    lon: 1,
    lat: 2,
    height: 3,
    created_at: ISO,
    frame: { width: 10 },
    heightRange: { min: 3, max: 3, mean: 3 },
    area_m2: 0,
    positions: [],
  })
  assert.deepEqual(Object.keys(result).sort(), ['ok', 'selection'])
  assert.deepEqual(Object.keys(result.selection).sort(), ['capturedAt', 'mode', 'pick_lonlat', 'polygon_wgs84'])
  assertNoPositions(result)
})
