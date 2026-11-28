/**
 * v1.8 Stage 5 (B1 / R3-2) — one token rule for every model-facing URL.
 *
 * A layer loaded through the extension service keeps the calling plugin's tokened
 * URL verbatim (`loadLayer(url)` → `layer.url`), so a sibling plugin's process
 * token can sit in this page's scene state. `earth_scene status` / `list` / `load`
 * echo that URL back to the model through `redactUrl`, which is therefore the one
 * gate that must redact any plugin's opaque token — not only this plugin's own
 * `/api/3dviewer/(tiles|files)/` one — while leaving ordinary route ids readable.
 *
 * `format.js` pulls `i18n.js` → React (the host provides it at runtime), so the
 * module is imported after the local stub loader is registered. Unlike the v1.6
 * suites, these assertions run the REAL `redactUrl`; no fake is injected.
 *
 * Scope note (R4-18): the three "工厂层" cases below pass that real function into
 * the factory deps by hand, so they prove the factories CALL `redactUrl`, not that
 * `ViewerSurface.js` HANDS IT OVER — deleting either production wiring line left
 * them green. The closing structural case reads the viewer source and fails when
 * either dependency object loses `redactUrl`.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import { createCommandBridge } from '../src/client/scene/command-bridge.js'
import { createSceneStatus } from '../src/client/scene/status.js'
import { makeCommandBridgeDeps } from './helpers/command-bridge-fixture.mjs'
import { readRepoFile } from './helpers/source.mjs'

register('./helpers/react-stub-loader.mjs', import.meta.url)
const { redactUrl } = await import('../src/client/format.js')

const ORIGIN = 'http://127.0.0.1:3080'

/** 32 random bytes as hex — the shape a sibling plugin's ROUTE_TOKEN takes. */
const FACADE_TOKEN = '0123456789abcdef'.repeat(4)
/** 16 base64url chars — this plugin's own process token. */
const BASE_TOKEN = 'AbCdEfGhIjKlMnOp'
/** 24 and 32 random bytes as base64url — opaque, just a different alphabet. */
const B64URL_TOKEN_32 = 'A1b2C3d4'.repeat(4)
const B64URL_TOKEN_48 = 'A1b2C3d4'.repeat(6)
/**
 * Two real `randomBytes(32).toString('base64url')` draws: 43 chars that START
 * with a lowercase letter and carry `-`/`_`. The previous "word prefix" id
 * exemption (`^[a-z][a-z0-9]*[_-]`) let exactly this shape through verbatim —
 * measured ~3% of draws — so these are the regression fixtures for R3-2.
 */
const B64URL_LOWER_TOKEN = 'z_jMXFAdIqs6aZKiqYWD1QFLrtuAfYfuEkrd1VA4pGs'
const B64URL_HYPHEN_TOKEN = 'v_-Sjot_-KCaDcgrNBXn23cXgCmkdoWC2rPY38F0VrA'
/** Ordinary route ids: long-ish but deliberately NOT opaque. */
const RUN_HEX_LIKE = 'run_0123456789abcdef0123456789abcdef'
const RUN_UUID = '550e8400-e29b-41d4-a716-446655440000'
const RUN_SHORT = 'run_diff_01'

const facadeFile = (token = FACADE_TOKEN) =>
  `${ORIGIN}/api/facade-restore/local-browse/file/${token}/dir_0123456789abcdef/region_tileset.json`

// ---------------------------------------------------------------------------
// Sibling-plugin token (the R3-2 leak): absolute and relative forms
// ---------------------------------------------------------------------------

test('兄弟插件 token：绝对 URL 的 64 位 hex 段被替换，目录 id / 文件名保留', () => {
  const redacted = redactUrl(facadeFile())
  assert.equal(
    redacted,
    `${ORIGIN}/api/facade-restore/local-browse/file/<token>/dir_0123456789abcdef/region_tileset.json`,
  )
  assert.ok(!redacted.includes(FACADE_TOKEN), 'token 不得残留在模型可见 URL 中')
  assert.ok(redacted.includes('dir_0123456789abcdef'), '非 token 的目录段必须保留')
  assert.ok(redacted.endsWith('/region_tileset.json'), '文件名必须保留')
})

test('兄弟插件 token：相对路径同样脱敏（loadLayer 存的就是 meta 给出的相对 URL）', () => {
  const relative = `/api/facade-restore/local-browse/file/${FACADE_TOKEN}/dir_0123456789abcdef/region_tileset.json`
  assert.equal(
    redactUrl(relative),
    '/api/facade-restore/local-browse/file/<token>/dir_0123456789abcdef/region_tileset.json',
  )
})

test('兄弟插件 token：outputs / assets / previews 等前缀同样脱敏，run id 保留', () => {
  const outputs = `${ORIGIN}/api/facade-restore/outputs/${FACADE_TOKEN}/${RUN_SHORT}/before/region_tileset.json`
  assert.equal(
    redactUrl(outputs),
    `${ORIGIN}/api/facade-restore/outputs/<token>/${RUN_SHORT}/before/region_tileset.json`,
  )
  const assets = `${ORIGIN}/api/other-plugin/assets/${FACADE_TOKEN}/icon.svg`
  assert.equal(redactUrl(assets), `${ORIGIN}/api/other-plugin/assets/<token>/icon.svg`)
})

test('base64url 字面量长 token 同样脱敏（32 / 48 位）', () => {
  for (const token of [B64URL_TOKEN_32, B64URL_TOKEN_48]) {
    const redacted = redactUrl(`${ORIGIN}/api/sibling/images/${token}/preview.png`)
    assert.equal(redacted, `${ORIGIN}/api/sibling/images/<token>/preview.png`)
    assert.ok(!redacted.includes(token))
  }
})

test('小写开头且含 -/_ 的 base64url token 同样脱敏（word-prefix 豁免的漏口）', () => {
  for (const token of [B64URL_LOWER_TOKEN, B64URL_HYPHEN_TOKEN]) {
    const redacted = redactUrl(`${ORIGIN}/api/other-plugin/outputs/${token}/run_diff_01/region_tileset.json`)
    assert.equal(redacted, `${ORIGIN}/api/other-plugin/outputs/<token>/run_diff_01/region_tileset.json`)
    assert.ok(!redacted.includes(token), '小写开头 / 带分隔符的 token 不得残留')
  }
})

test('id 豁免收窄：机器 id 保留，词前缀 + base64 载荷仍然脱敏', () => {
  // `run_` + uuid-or-hex is a real id shape: keep it readable.
  const keep = [
    `/api/facade-restore/runs/run_${'0123456789abcdef'.repeat(2)}/status`,
    '/api/facade-restore/buildings/layer-550e8400-e29b-41d4-a716-446655440000/view',
  ]
  for (const url of keep) assert.equal(redactUrl(url), url, `${url} 是机器 id，不应脱敏`)
  // A long segment that merely starts `word_` is NOT an id when the suffix is a
  // mixed-case base64 payload; exempting it was the R3-2 leak.
  const opaque = '/api/facade-restore/outputs/job_AbCdEf0123456789abcdefghijklmnop/region_tileset.json'
  assert.equal(redactUrl(opaque), '/api/facade-restore/outputs/<token>/region_tileset.json')
})

// ---------------------------------------------------------------------------
// This plugin's own 16-char token: the legacy rule must stay intact
// ---------------------------------------------------------------------------

test('本插件 token：/api/3dviewer/(tiles|files)/<16 位>/ 规则保持不变', () => {
  const tiles = `${ORIGIN}/api/3dviewer/tiles/${BASE_TOKEN}/AXBpY2Rl/region_tileset.json`
  assert.equal(
    redactUrl(tiles),
    `${ORIGIN}/api/3dviewer/tiles/<token>/AXBpY2Rl/region_tileset.json`,
  )
  const files = `/api/3dviewer/files/${BASE_TOKEN}/captures/view.png`
  assert.equal(redactUrl(files), '/api/3dviewer/files/<token>/captures/view.png')
})

// ---------------------------------------------------------------------------
// No over-redaction: ordinary route ids stay readable
// ---------------------------------------------------------------------------

test('不误伤：普通 /api/.../outputs/<runid>/... 与 UUID 原样返回', () => {
  for (const runId of [RUN_SHORT, RUN_HEX_LIKE, RUN_UUID]) {
    const plain = `${ORIGIN}/api/3dviewer/outputs/${runId}/report.html`
    assert.equal(redactUrl(plain), plain, `run id ${runId} 不应被当作 token`)
    const facadePlain = `/api/facade-restore/outputs/${runId}/before/region_tileset.json`
    assert.equal(redactUrl(facadePlain), facadePlain, `run id ${runId} 在兄弟插件前缀下也不应被脱敏`)
  }
})

test('不误伤：普通远程 URL、短路径段与查询串保持原样', () => {
  const remote = 'https://tiles.example.com/city/region/tileset.json'
  assert.equal(redactUrl(remote), remote)
  const query = `${ORIGIN}/api/3dviewer/tiles/${BASE_TOKEN}/AXBpY2Rl/region_tileset.json?v=2#top`
  assert.equal(
    redactUrl(query),
    `${ORIGIN}/api/3dviewer/tiles/<token>/AXBpY2Rl/region_tileset.json?v=2#top`,
  )
})

test('非字符串输入原样透传（状态字段可能是 null / 数字）', () => {
  for (const value of [null, undefined, 0, 42, true, {}]) {
    assert.equal(redactUrl(value), value)
  }
})

// ---------------------------------------------------------------------------
// Factory layer: status and load echo run through the redactUrl they are given
// ---------------------------------------------------------------------------

function makeSceneStatus(url) {
  const viewer = {
    camera: {
      positionCartographic: { longitude: 1.995, latitude: 0.532, height: 812.4 },
      heading: 0.3,
      pitch: -0.7,
    },
    canvas: { width: 1200, height: 700 },
    resolutionScale: 0.85,
    scene: { globe: { depthTestAgainstTerrain: true, maximumScreenSpaceError: 3 } },
  }
  return createSceneStatus({
    getCesium: () => ({ Math: { toDegrees: (radians) => (radians * 180) / Math.PI } }),
    getViewer: () => viewer,
    getSources: () => ({ imagery: [], terrain: [], settings: { quality: 'high' } }),
    getLayers: () => [
      {
        id: 'facade-1',
        name: 'Facade region',
        visible: true,
        url,
        tileset: { statistics: { numberOfTilesWithContentReady: 4, numberOfPendingRequests: 0, numberOfTrianglesSelected: 900 } },
      },
    ],
    getOverlayLayers: () => ({ list: () => [] }),
    getAgentOverlays: () => ({ drawnFeatures: 0, measuredCount: 0, draw: [], measure: [] }),
    getToolMode: () => 'identify',
    getFps: () => null,
    getBusy: () => false,
    t: (key) => key,
    redactUrl,
    normalizeQuality: (value) => value,
  })
}

test('工厂层：earth_scene status 的 layers[].url 不含兄弟插件 token', async () => {
  const status = await makeSceneStatus(facadeFile()).collectSceneStatus()
  const url = status.layers[0].url
  assert.equal(
    url,
    `${ORIGIN}/api/facade-restore/local-browse/file/<token>/dir_0123456789abcdef/region_tileset.json`,
  )
  assert.ok(!JSON.stringify(status).includes(FACADE_TOKEN), 'status 全量载荷不得带 token')
})

test('工厂层：earth_scene list 的 layers[].url 同样不含兄弟插件 token', async () => {
  const status = makeSceneStatus(facadeFile())
  const bridge = createCommandBridge(
    makeCommandBridgeDeps({
      overrides: {
        getLayers: () => [],
        collectSceneStatus: () => status.collectSceneStatus(),
        redactUrl,
      },
    }),
  )
  const result = await bridge.runCommand('list', {})
  assert.equal(
    result.layers[0].url,
    `${ORIGIN}/api/facade-restore/local-browse/file/<token>/dir_0123456789abcdef/region_tileset.json`,
  )
  assert.ok(!JSON.stringify(result).includes(FACADE_TOKEN), 'list 载荷不得带 token')
})

test('工厂层：earth_scene load 回显的 layer.url 不含兄弟插件 token', async () => {
  const bridge = createCommandBridge(
    makeCommandBridgeDeps({
      overrides: {
        getMeta: () => ({}),
        getLayers: () => [{ id: 'facade-1' }],
        loadTileset: async (url, name) => ({ id: 'facade-1', name: name || 'layer', url }),
        collectSceneStatus: async () => ({ view: { lon: 0, lat: 0, height: 1 } }),
        redactUrl,
      },
    }),
  )
  const result = await bridge.runCommand('load', { url: facadeFile(), name: 'Facade region' })
  assert.equal(
    result.layer.url,
    `${ORIGIN}/api/facade-restore/local-browse/file/<token>/dir_0123456789abcdef/region_tileset.json`,
  )
  assert.ok(!JSON.stringify(result).includes(FACADE_TOKEN), 'load 回显不得带 token')
  assert.equal(result.loaded, true)
  assert.equal(result.layers_count, 1)
})

// ---------------------------------------------------------------------------
// Production wiring: ViewerSurface must hand redactUrl to BOTH factories
// ---------------------------------------------------------------------------

const VIEWER_SOURCE_PATH = 'src/client/viewer/ViewerSurface.js'

/**
 * The two production call sites and the model-visible exit each one feeds.
 * `status.js` / `command-bridge.js` read `deps.redactUrl` without a fallback
 * (status.js:17, command-bridge.js:22) and call it unconditionally
 * (status.js:49, command-bridge.js:89), so a missing wiring is a TypeError at
 * model time — this list is what the structural case below pins down.
 */
const WIRINGS = [
  { marker: 'const sceneStatus = createSceneStatus(', exit: 'earth_scene status' },
  { marker: 'const commandBridge = createCommandBridge(', exit: 'earth_scene list / load' },
]

/** Index just past the closing quote of the string literal starting at `index`. */
function skipString(source, index) {
  const quote = source[index]
  for (let cursor = index + 1; cursor < source.length; cursor += 1) {
    if (source[cursor] === '\\') {
      cursor += 1
      continue
    }
    if (source[cursor] === quote) return cursor + 1
  }
  throw new Error(`未闭合的字符串字面量 @${index}`)
}

/**
 * The object literal passed to one factory call, cut by brace balancing from the
 * `{` after `marker`. Strings and comments are skipped so a brace inside them
 * cannot end the block early. Returns `null` when the call is absent or the
 * braces do not balance — a loud failure, never a silent pass.
 */
function factoryDepsBlock(source, marker) {
  const callAt = source.indexOf(marker)
  if (callAt < 0) return null
  const open = source.indexOf('{', callAt + marker.length)
  if (open < 0) return null
  let depth = 0
  for (let cursor = open; cursor < source.length; cursor += 1) {
    const char = source[cursor]
    if (char === "'" || char === '"' || char === '`') {
      cursor = skipString(source, cursor) - 1
      continue
    }
    if (char === '/' && source[cursor + 1] === '/') {
      const newline = source.indexOf('\n', cursor)
      cursor = newline < 0 ? source.length : newline
      continue
    }
    if (char === '/' && source[cursor + 1] === '*') {
      const end = source.indexOf('*/', cursor + 2)
      cursor = end < 0 ? source.length : end + 1
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open, cursor + 1)
    }
  }
  return null
}

/** Top-level `key` / `key: value` entries of an object literal block. */
function dependencyEntries(block) {
  const body = block.slice(1, -1)
  const entries = []
  let depth = 0
  let current = ''
  for (let cursor = 0; cursor < body.length; cursor += 1) {
    const char = body[cursor]
    if (char === "'" || char === '"' || char === '`') {
      const end = skipString(body, cursor)
      current += body.slice(cursor, end)
      cursor = end - 1
      continue
    }
    if (char === '/' && body[cursor + 1] === '/') {
      const newline = body.indexOf('\n', cursor)
      cursor = newline < 0 ? body.length : newline
      continue
    }
    if (char === '/' && body[cursor + 1] === '*') {
      const end = body.indexOf('*/', cursor + 2)
      cursor = end < 0 ? body.length : end + 1
      continue
    }
    if (char === '{' || char === '(' || char === '[') depth += 1
    else if (char === '}' || char === ')' || char === ']') depth -= 1
    if (char === ',' && depth === 0) {
      entries.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  const tail = current.trim()
  if (tail) entries.push(tail)
  return entries
}

/**
 * A dependency is wired only when the property is present AND bound to itself:
 * shorthand `redactUrl,` or the explicit `redactUrl: redactUrl`. A stub such as
 * `redactUrl: undefined` is not a wiring.
 */
function isWired(entries, name) {
  return entries.some((entry) => entry === name || entry === `${name}: ${name}`)
}

/**
 * Copy of the source with one wiring line removed from the block of `marker`,
 * or `null` when the line is not found. Used only by the non-vacuity self-check.
 */
function dropWiring(source, marker) {
  const block = factoryDepsBlock(source, marker)
  if (!block) return null
  const mutated = block.replace(/\n\s*redactUrl,\n/, '\n')
  if (mutated === block) return null
  const at = source.indexOf(block)
  return source.slice(0, at) + mutated + source.slice(at + block.length)
}

test('接线：ViewerSurface 把导入的 redactUrl 同时接进 createSceneStatus / createCommandBridge', () => {
  const source = readRepoFile(VIEWER_SOURCE_PATH)

  // The value wired in must be the real formatter, not something local.
  assert.match(
    source,
    /import \{[^}]*\bredactUrl\b[^}]*\} from '\.\.\/format\.js'/,
    'ViewerSurface 必须从 ../format.js 导入 redactUrl',
  )
  // An import alone proves nothing about the binding actually used: a same-named
  // local (`const redactUrl = (value) => value`) would shadow it and turn both
  // wirings into no-ops while the import assertion above still passes.
  assert.doesNotMatch(
    source,
    /(?:^|\n)\s*(?:const|let|var)\s+redactUrl\b|\bfunction\s+redactUrl\s*\(/,
    'redactUrl 不得被同名局部声明遮蔽；接线必须解析到 format.js 的真实实现',
  )

  for (const { marker, exit } of WIRINGS) {
    // Exactly one production call, so an earlier decoy cannot satisfy the guard.
    assert.equal(
      source.split(marker).length - 1,
      1,
      `${exit}：ViewerSurface 中必须只有一处生产调用 ${marker}`,
    )
    const block = factoryDepsBlock(source, marker)
    assert.ok(block, `${exit}：${marker}…) 的依赖对象必须能被括号配平截取`)
    assert.ok(
      isWired(dependencyEntries(block), 'redactUrl'),
      `${exit}：生产接线缺少 redactUrl（真实会话会以 undefined 调用并抛 TypeError）`,
    )
  }

  // Non-vacuity self-check: removing either wiring line from a COPY must make the
  // same detector report the dep as missing. This keeps the guard honest even if
  // the parsing above ever degrades into a trivial match.
  for (const { marker, exit } of WIRINGS) {
    const without = dropWiring(source, marker)
    assert.ok(without, `${exit}：自检必须能在依赖块内定位 redactUrl 行`)
    const block = factoryDepsBlock(without, marker)
    assert.ok(block, `${exit}：删掉接线后依赖块仍应可截取`)
    assert.equal(
      isWired(dependencyEntries(block), 'redactUrl'),
      false,
      `${exit}：接线被删后检测器必须判定为缺失`,
    )
  }
})
