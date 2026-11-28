/**
 * v1.5.2 security regressions (host side).
 *
 * Covers the two P1 findings from the 1.5.1 audit:
 *   - H1: a proxied upstream body that errors mid-stream must never surface as an
 *     uncaught exception (it used to be able to terminate the Host process);
 *   - H2: a junction/symlink to a drive root must not widen the folder allowlist,
 *     and `tilesHandler` must refuse to serve from such a root even if an older
 *     build had remembered it.
 *   - B1: a folder that was authorized and later replaced by a junction/symlink
 *     must stop serving as soon as its live realpath no longer matches the
 *     fingerprint recorded at authorization time.
 *   - R1-5: the shared route wrapper refuses every verb outside a route's
 *     allow-list, so a handler without its own `req.method` check can no longer
 *     answer POST/PUT/DELETE/PATCH with the GET body.
 *   - R1-4: `/tiles` serves tile formats only, so an .html/.svg/.js payload in a
 *     user-opened data folder is never delivered with an active same-origin
 *     content type; every served file (and refusal) carries `nosniff`.
 *   - R2-3: `/files` serves capture images only, so a planted .html/.svg/.js/
 *     .mjs/.css in the capture folder cannot come back with an active content
 *     type from the shared MIME table (the same gate `/tiles` already had).
 *
 * DSH_HOME is redirected before importing host modules: constants.js freezes the
 * state paths at import time, so the remembered-folder test must not touch the
 * real user profile.
 */
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

const previousHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'dsh-de-sec-'))
process.env.DSH_HOME = home

const { registerRoutes, streamRemoteBody, scanHandler, tilesHandler } = await import(new URL('../src/host/routes.js', import.meta.url).href)
const { isSafeOpenedDirectory } = await import(new URL('../src/host/paths.js', import.meta.url).href)
const { createRecentDirectories } = await import(new URL('../src/host/directories.js', import.meta.url).href)
const { API, CAPTURES_DIR, CESIUM_ROUTE, FILES_ROUTE, SCENE_ROUTE, SOURCES_ROUTE, TILES_ROUTE, TOKEN, VISION_CONFIG_ROUTE } = await import(
  new URL('../src/host/constants.js', import.meta.url).href
)
const { toB64 } = await import(new URL('../src/host/paths.js', import.meta.url).href)

after(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

/** Minimal response double: a real Writable (pipeline needs one) plus writeHead. */
function fakeResponse() {
  const res = new PassThrough()
  const chunks = []
  res.statusCode = null
  res.headers = null
  res.writeHead = (status, headers) => {
    res.statusCode = status
    res.headers = headers
    return res
  }
  res.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
  res.text = () => chunks.map((chunk) => chunk.toString('utf8')).join('')
  return res
}

function fakeRequest(url, headers = {}) {
  const req = new EventEmitter()
  req.url = url
  req.headers = headers
  req.destroy = () => {
    req.destroyed = true
  }
  return req
}

test('H1: streamRemoteBody swallows a mid-stream upstream error (no uncaughtException)', async () => {
  const uncaught = []
  const onUncaught = (error) => uncaught.push(error)
  process.on('uncaughtException', onUncaught)
  try {
    const source = new Readable({ read() {} })
    const req = fakeRequest('/api/3dviewer/remote/x')
    const res = fakeResponse()
    streamRemoteBody(source, req, res)
    source.push(Buffer.from('{"asset":'))
    // The upstream dies after the first chunk: this is the exact shape that used
    // to escape `.pipe()` as an unhandled 'error' event.
    source.destroy(new Error('upstream terminated'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.deepEqual(uncaught, [], 'mid-stream upstream error must not surface as uncaughtException')
  } finally {
    process.removeListener('uncaughtException', onUncaught)
  }
})

test('H1: streamRemoteBody cancels the upstream when the page goes away', async () => {
  const source = new Readable({ read() {} })
  const req = fakeRequest('/api/3dviewer/remote/x')
  const res = fakeResponse()
  streamRemoteBody(source, req, res)
  source.push(Buffer.from('partial'))
  req.emit('close')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(source.destroyed, true, 'page close must destroy the upstream stream')
})

test('H1: streamRemoteBody stops an oversized upstream body', async () => {
  const source = new Readable({ read() {} })
  const req = fakeRequest('/api/3dviewer/remote/x')
  const res = fakeResponse()
  streamRemoteBody(source, req, res, { maxBytes: 8 })
  source.push(Buffer.alloc(32, 1))
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(source.destroyed, true, 'body above the byte budget must be destroyed')
})

test('H2: isSafeOpenedDirectory rejects roots, UNC and extended spellings', () => {
  const windowsRoots = ['C:\\', 'C:/', '\\\\server\\share', '\\\\.\\C:', '\\\\?\\C:\\data']
  for (const value of windowsRoots) assert.equal(isSafeOpenedDirectory(value), false, `${value} must be rejected`)
  assert.equal(isSafeOpenedDirectory('relative\\folder'), false)
  assert.equal(isSafeOpenedDirectory(''), false)
  // A normal subfolder and the current repo folder are safe on every platform.
  const normal = process.platform === 'win32' ? 'C:\\Users' : '/tmp'
  assert.equal(isSafeOpenedDirectory(normal), true)
})

test('H2: scanHandler refuses a junction to a drive root and widens nothing', { skip: process.platform !== 'win32' }, async (t) => {
  const linkRoot = join(home, 'junction-to-c')
  try {
    await symlink('C:\\', linkRoot, 'junction')
  } catch (error) {
    t.skip(`junction creation is not available here: ${error?.code ?? error}`)
    return
  }
  const allowedDirs = new Set()
  const url = `/api/3dviewer/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(linkRoot)}`
  const res = fakeResponse()
  await scanHandler(fakeRequest(url, { 'x-dsh-panel': '1' }), res, allowedDirs)
  assert.notEqual(res.statusCode, 200, 'a junction to C:\\ must not be accepted')
  assert.equal(allowedDirs.size, 0, 'no directory may be added for a junction to a root')
  assert.ok(![...allowedDirs].some((entry) => entry === 'C:\\'), 'the drive root must never enter the allowlist')
})

test('H2: scanHandler accepts a normal folder inside the temp home', async () => {
  const folder = join(home, 'data')
  await mkdir(join(folder, 'sub'), { recursive: true })
  await writeFile(join(folder, 'sub', 'tileset.json'), '{"asset":{"version":"1.0"}}')
  const allowedDirs = new Set()
  const url = `/api/3dviewer/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(folder)}`
  const res = fakeResponse()
  await scanHandler(fakeRequest(url, { 'x-dsh-panel': '1' }), res, allowedDirs)
  assert.equal(res.statusCode, 200, res.text())
  assert.ok(allowedDirs.size > 0, 'a normal folder must still be allowed')
  // A second scan without the panel header is rejected before touching disk.
  const denied = fakeResponse()
  await scanHandler(fakeRequest(url), denied, new Set())
  assert.equal(denied.statusCode, 403)
})

test('H2: tilesHandler rejects a drive root even when an old allowlist contained it', async () => {
  const url = `/api/3dviewer/tiles/${encodeURIComponent(TOKEN)}/${encodeURIComponent(toB64('C:\\'))}/Windows/win.ini`
  const res = fakeResponse()
  await tilesHandler(fakeRequest(url), res, new Set(['C:\\']))
  assert.equal(res.statusCode, 403, 'a drive root must never be served, even if remembered')
})

test('H2: directories restore skips a remembered root but keeps a normal folder', async () => {
  const folder = join(home, 'remembered')
  await mkdir(folder, { recursive: true })
  const realFolder = await realpath(folder)
  const stateDir = join(home, 'digital-earth')
  await mkdir(stateDir, { recursive: true })
  await writeFile(
    join(stateDir, 'directories.json'),
    JSON.stringify([
      { path: 'C:\\', at: '2026-01-01T00:00:00.000Z' },
      // Newer builds persist the real path seen at authorization time; restore
      // only trusts an entry that still resolves there (B1).
      { path: folder, realPath: realFolder, at: '2026-01-02T00:00:00.000Z' },
    ]),
  )
  const allowedDirs = new Set()
  const directories = createRecentDirectories(allowedDirs)
  await directories.restore()
  assert.ok(![...allowedDirs].some((entry) => entry === 'C:\\'), 'restore must never allow the drive root')
  assert.ok([...allowedDirs].some((entry) => entry.toLowerCase().startsWith(folder.toLowerCase())), 'normal folders still restore')
})

test('H2/B1: tilesHandler returns 403 after an authorized folder is replaced by a junction', { skip: process.platform !== 'win32' }, async (t) => {
  const dataDir = join(home, 'tiles-redirect', 'data')
  const outside = join(home, 'tiles-redirect', 'outside')
  await mkdir(join(dataDir, 'sub'), { recursive: true })
  await mkdir(outside, { recursive: true })
  await writeFile(join(dataDir, 'sub', 'tileset.json'), '{"asset":{"version":"1.0"}}')
  await writeFile(join(outside, 'DE-JUNCTION-SECRET.json'), '{"s":"DE-JUNCTION-SECRET"}')

  const allowedDirs = new Set()
  const scanUrl = `/api/3dviewer/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(dataDir)}`
  const scanned = fakeResponse()
  await scanHandler(fakeRequest(scanUrl, { 'x-dsh-panel': '1' }), scanned, allowedDirs)
  assert.equal(scanned.statusCode, 200, scanned.text())
  const tilesUrl = (rel) => `/api/3dviewer/tiles/${encodeURIComponent(TOKEN)}/${encodeURIComponent(toB64(dataDir))}/${rel}`
  // Control: the folder serves normally while it is still the authorized one.
  const control = fakeResponse()
  await tilesHandler(fakeRequest(tilesUrl('sub/tileset.json')), control, allowedDirs)
  assert.equal(control.statusCode, 200, 'an unchanged authorized folder must still serve')

  // Replace the authorized folder with a junction to an unrelated tree.
  await rm(dataDir, { recursive: true, force: true })
  try {
    await symlink(outside, dataDir, 'junction')
  } catch (error) {
    t.skip(`junction creation is not available here: ${error?.code ?? error}`)
    return
  }

  const leaked = fakeResponse()
  await tilesHandler(fakeRequest(tilesUrl('DE-JUNCTION-SECRET.json')), leaked, allowedDirs)
  assert.equal(leaked.statusCode, 403, 'a spelling replaced by a junction must not serve its new target')
  assert.ok(!leaked.text().includes('DE-JUNCTION-SECRET'), 'no byte from outside the authorized tree may be served')

  // An older in-memory allowlist has no fingerprint at all; its spelling must
  // not follow a replacement either (the check falls back to the spelling as
  // the expected real path).
  const legacy = fakeResponse()
  await tilesHandler(fakeRequest(tilesUrl('DE-JUNCTION-SECRET.json')), legacy, new Set([dataDir]))
  assert.equal(legacy.statusCode, 403, 'an unfingerprinted allowlist entry must not follow the replacement')
  assert.ok(!legacy.text().includes('DE-JUNCTION-SECRET'))
})

// ---------------------------------------------------------------------------
// R1-4: /tiles is a tile server, not a web root
//
// A folder the user opened is only authorised for tile payloads. Without an
// extension gate, serveFile() happily returned a payload.html/.svg/.js that sat
// next to a tileset with an active content type from the DSH origin, and no
// response carried `nosniff`. The route now refuses every non-tile extension
// before touching the file, and served content (plus refusals) is inert.
// ---------------------------------------------------------------------------

test('R1-4: /tiles refuses active content in an authorized folder and serves tiles with nosniff', async () => {
  const folder = join(home, 'mime', 'data')
  await mkdir(join(folder, 'sub'), { recursive: true })
  await writeFile(join(folder, 'sub', 'tileset.json'), '{"asset":{"version":"1.0"}}')
  await writeFile(join(folder, 'sub', 'model.glb'), Buffer.from([0x67, 0x6c, 0x54, 0x46]))
  await writeFile(join(folder, 'sub', 'texture.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await writeFile(join(folder, 'sub', 'payload.html'), '<script>window.DE_PWNED=1</script>')
  await writeFile(
    join(folder, 'sub', 'payload.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg"><script>window.DE_PWNED=1</script></svg>',
  )
  await writeFile(join(folder, 'sub', 'payload.js'), 'window.DE_PWNED=1')
  // A distinct upper-case spelling: the gate must compare extensions case-insensitively.
  await writeFile(join(folder, 'sub', 'UPPER.HTML'), '<script>window.DE_PWNED=1</script>')

  const allowedDirs = new Set()
  const scanUrl = `/api/3dviewer/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(folder)}`
  const scanned = fakeResponse()
  await scanHandler(fakeRequest(scanUrl, { 'x-dsh-panel': '1' }), scanned, allowedDirs)
  assert.equal(scanned.statusCode, 200, scanned.text())

  const tilesUrl = (rel) =>
    `/api/3dviewer/tiles/${encodeURIComponent(TOKEN)}/${encodeURIComponent(toB64(folder))}/${rel}`
  const serve = async (rel) => {
    const res = fakeResponse()
    const ended = new Promise((resolve) => res.once('end', resolve))
    const req = fakeRequest(tilesUrl(rel))
    req.method = 'GET'
    await tilesHandler(req, res, allowedDirs)
    await ended
    return res
  }

  for (const name of ['payload.html', 'payload.svg', 'payload.js', 'UPPER.HTML']) {
    const res = await serve(`sub/${name}`)
    assert.equal(res.statusCode, 404, `${name} must not be served from a data folder`)
    assert.ok(!res.text().includes('DE_PWNED'), `no byte of ${name} may be returned`)
    assert.equal(res.headers['x-content-type-options'], 'nosniff', `${name} refusal must be inert`)
  }

  const json = await serve('sub/tileset.json')
  assert.equal(json.statusCode, 200)
  assert.equal(json.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(json.headers['cache-control'], 'public, max-age=60')
  assert.equal(json.headers['x-content-type-options'], 'nosniff')
  assert.equal(json.text(), '{"asset":{"version":"1.0"}}')

  const glb = await serve('sub/model.glb')
  assert.equal(glb.statusCode, 200)
  assert.equal(glb.headers['content-type'], 'model/gltf-binary', 'a .glb keeps its original content type')
  assert.equal(glb.headers['x-content-type-options'], 'nosniff')

  const png = await serve('sub/texture.png')
  assert.equal(png.statusCode, 200)
  assert.equal(png.headers['content-type'], 'image/png')
  assert.equal(png.headers['x-content-type-options'], 'nosniff')

  // HEAD semantics stay intact on a served tile.
  const headReq = fakeRequest(tilesUrl('sub/tileset.json'))
  headReq.method = 'HEAD'
  const headRes = fakeResponse()
  await tilesHandler(headReq, headRes, allowedDirs)
  assert.equal(headRes.statusCode, 200)
  assert.equal(headRes.text(), '')
})

// ---------------------------------------------------------------------------
// R1-5: the shared route wrapper owns the verb allow-list
//
// The host web server dispatches every verb to a function responder, so a
// handler without its own `req.method` check used to answer POST/PUT/DELETE/
// PATCH with the same 200 body as GET (`serveFile` only skips the body for
// HEAD). Every route now declares the verbs it accepts and the wrapper refuses
// the rest with 405 before the origin/connection fence.
// ---------------------------------------------------------------------------

/** Mount the production router on a recording ctx (no real web server needed). */
function mountRoutes() {
  const routes = []
  const allowedDirs = new Set()
  const ctx = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    effect(callback) {
      callback()
    },
    get(name) {
      return name === 'connection' ? { requestRejection: () => undefined } : undefined
    },
  }
  registerRoutes(ctx, {
    allowedDirs,
    bridge: { dispose() {} },
    directories: { list: () => [], rememberScannedDirectory() {} },
  })
  return {
    allowedDirs,
    exact: (path) => routes.find((route) => route.kind === 'exact' && route.path === path),
    prefix: (path) => routes.find((route) => route.kind === 'prefix' && route.path === path),
  }
}

/** Run one mounted route handler to completion; resolves once the response ends. */
async function callRoute(route, request) {
  assert.ok(route, 'the route must be registered')
  const res = fakeResponse()
  const ended = new Promise((resolve) => res.once('end', resolve))
  await route.handler(request, res)
  await ended
  return res
}

/** Header-only request double for the verbs that never read a body. */
function plainRequest(method, url, headers = {}) {
  const req = fakeRequest(url, headers)
  req.method = method
  return req
}

/** Real readable request for the write verbs whose handlers parse a body. */
function bodyRequest(method, url, body, headers = {}) {
  const req = new PassThrough()
  req.method = method
  req.url = url
  req.headers = headers
  req.end(body)
  return req
}

test('R1-5: /tiles and /cesium refuse non-GET verbs and keep GET/HEAD serving', async () => {
  const folder = join(home, 'verbs', 'data')
  await mkdir(join(folder, 'sub'), { recursive: true })
  await writeFile(join(folder, 'sub', 'tileset.json'), '{"asset":{"version":"1.1"}}')
  const { allowedDirs, exact, prefix } = mountRoutes()

  // Authorise the folder through the real GET /scan route: its gesture-driven
  // allowlist write must keep working.
  const scanUrl = `${API}/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(folder)}`
  const scanned = await callRoute(exact(`${API}/scan`), plainRequest('GET', scanUrl, { 'x-dsh-panel': '1' }))
  assert.equal(scanned.statusCode, 200, scanned.text())
  assert.ok(allowedDirs.size > 0, 'GET /scan must still authorise the folder')

  const tilesUrl = (rel) =>
    `${TILES_ROUTE}/${encodeURIComponent(TOKEN)}/${encodeURIComponent(toB64(folder))}/${rel}`
  const tilesRoute = prefix(TILES_ROUTE)
  const served = await callRoute(tilesRoute, plainRequest('GET', tilesUrl('sub/tileset.json')))
  assert.equal(served.statusCode, 200, served.text())
  assert.equal(served.text(), '{"asset":{"version":"1.1"}}')
  const servedHead = await callRoute(tilesRoute, plainRequest('HEAD', tilesUrl('sub/tileset.json')))
  assert.equal(servedHead.statusCode, 200, 'HEAD must stay a 200 header-only answer')
  assert.equal(servedHead.text(), '')
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const denied = await callRoute(tilesRoute, plainRequest(method, tilesUrl('sub/tileset.json')))
    assert.equal(denied.statusCode, 405, `${method} /tiles must be refused, not served with a 200 body`)
    assert.equal(denied.text(), 'method not allowed')
  }
  // The fence and the allowlist are untouched for GET: wrong token stays 403,
  // an unknown file stays 404.
  const wrongToken = `${TILES_ROUTE}/${encodeURIComponent('not-the-token')}/${encodeURIComponent(toB64(folder))}/sub/tileset.json`
  assert.equal((await callRoute(tilesRoute, plainRequest('GET', wrongToken))).statusCode, 403)
  assert.equal((await callRoute(tilesRoute, plainRequest('GET', tilesUrl('sub/missing.json')))).statusCode, 404)

  const cesiumRoute = prefix(CESIUM_ROUTE)
  const cesiumGet = await callRoute(cesiumRoute, plainRequest('GET', `${CESIUM_ROUTE}/index.js`))
  assert.equal(cesiumGet.statusCode, 200)
  assert.ok(cesiumGet.text().length > 0, 'the Cesium bundle must still be served')
  const cesiumHead = await callRoute(cesiumRoute, plainRequest('HEAD', `${CESIUM_ROUTE}/index.js`))
  assert.equal(cesiumHead.statusCode, 200)
  assert.equal(cesiumHead.text(), '')
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const denied = await callRoute(cesiumRoute, plainRequest(method, `${CESIUM_ROUTE}/index.js`))
    assert.equal(denied.statusCode, 405, `${method} /cesium must be refused`)
    assert.equal(denied.text(), 'method not allowed')
  }
  assert.equal((await callRoute(cesiumRoute, plainRequest('GET', `${CESIUM_ROUTE}/missing.js`))).statusCode, 404)
})

test('R1-5: /meta and /scan refuse non-GET verbs before the origin fence; /files keeps 405', async () => {
  const folder = join(home, 'verbs', 'scan-target')
  await mkdir(folder, { recursive: true })
  const { allowedDirs, exact, prefix } = mountRoutes()
  const scanUrl = `${API}/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(folder)}`

  const metaRoute = exact(`${API}/meta`)
  assert.equal((await callRoute(metaRoute, plainRequest('GET', `${API}/meta`))).statusCode, 200)
  for (const method of ['POST', 'DELETE']) {
    const denied = await callRoute(metaRoute, plainRequest(method, `${API}/meta`))
    assert.equal(denied.statusCode, 405, `${method} /meta must be refused`)
  }
  // Ordering matches the facade-restore router: the verb gate runs first, then
  // the same-origin/connection fence answers GET requests from foreign origins.
  assert.equal((await callRoute(metaRoute, plainRequest('POST', `${API}/meta`, { 'sec-fetch-site': 'cross-site' }))).statusCode, 405)
  assert.equal((await callRoute(metaRoute, plainRequest('GET', `${API}/meta`, { 'sec-fetch-site': 'cross-site' }))).statusCode, 403)

  // A refused verb must not reach the handler, so it must not widen the allowlist.
  const scanRoute = exact(`${API}/scan`)
  const postScan = await callRoute(scanRoute, plainRequest('POST', scanUrl, { 'x-dsh-panel': '1' }))
  assert.equal(postScan.statusCode, 405)
  assert.equal(allowedDirs.size, 0, 'a refused verb must never write the allowlist')
  // GET keeps authorising, and still requires the token and the panel header.
  assert.equal((await callRoute(scanRoute, plainRequest('GET', scanUrl, { 'x-dsh-panel': '1' }))).statusCode, 200)
  assert.ok(allowedDirs.size > 0)
  assert.equal((await callRoute(scanRoute, plainRequest('GET', scanUrl))).statusCode, 403)
  const badTokenUrl = `${API}/scan?token=nope&dir=${encodeURIComponent(folder)}`
  assert.equal((await callRoute(scanRoute, plainRequest('GET', badTokenUrl, { 'x-dsh-panel': '1' }))).statusCode, 403)

  // /files already answered 405 for write verbs; that answer must not regress.
  const filesRoute = prefix(FILES_ROUTE)
  for (const method of ['POST', 'DELETE']) {
    const denied = await callRoute(filesRoute, plainRequest(method, `${FILES_ROUTE}/${TOKEN}/shot.png`))
    assert.equal(denied.statusCode, 405, `${method} /files must stay 405`)
    assert.equal(denied.text(), 'method not allowed')
  }
})

test('R1-5: routes with real write verbs keep them (sources PUT, scene PUT)', async () => {
  const { exact } = mountRoutes()
  const sourcesRoute = exact(`${SOURCES_ROUTE}/${TOKEN}`)
  assert.equal((await callRoute(sourcesRoute, plainRequest('GET', `${SOURCES_ROUTE}/${TOKEN}`))).statusCode, 200)
  const saved = await callRoute(sourcesRoute, bodyRequest('PUT', `${SOURCES_ROUTE}/${TOKEN}`, '{broken'))
  assert.equal(saved.statusCode, 400, 'PUT must reach saveSourcesHandler, which owns body validation')
  assert.equal(saved.text(), 'invalid json')

  const sceneRoute = exact(`${SCENE_ROUTE}/${TOKEN}`)
  const scenePut = await callRoute(sceneRoute, bodyRequest('PUT', `${SCENE_ROUTE}/${TOKEN}?session=verbs`, '{broken'))
  assert.equal(scenePut.statusCode, 400, 'PUT must reach sceneSnapshotHandler')
  assert.equal(scenePut.text(), 'invalid json')
  // HEAD was refused before the change and stays refused.
  assert.equal((await callRoute(sceneRoute, plainRequest('HEAD', `${SCENE_ROUTE}/${TOKEN}?session=verbs`))).statusCode, 405)

  // v1.7.0 routes registered through registerRoutes must allow their write verbs in ROUTE_METHODS.
  const instancesRoute = exact(`${API}/vision-instances/${TOKEN}`)
  assert.equal((await callRoute(instancesRoute, bodyRequest('POST', `${API}/vision-instances/${TOKEN}`, '{}'))).statusCode, 403)
  assert.equal((await callRoute(instancesRoute, plainRequest('DELETE', `${API}/vision-instances/${TOKEN}`))).statusCode, 405)

  const visionConfigRoute = exact(`${VISION_CONFIG_ROUTE}/${TOKEN}`)
  assert.equal((await callRoute(visionConfigRoute, bodyRequest('PUT', `${VISION_CONFIG_ROUTE}/${TOKEN}`, '{}'))).statusCode, 403)
  assert.equal((await callRoute(visionConfigRoute, bodyRequest('POST', `${VISION_CONFIG_ROUTE}/${TOKEN}`, '{}'))).statusCode, 405)

  const placesRoute = exact(`${API}/places/${TOKEN}`)
  assert.equal((await callRoute(placesRoute, bodyRequest('POST', `${API}/places/${TOKEN}`, '{}'))).statusCode, 403)
  assert.equal((await callRoute(placesRoute, bodyRequest('PUT', `${API}/places/${TOKEN}`, '{}'))).statusCode, 403)
  assert.equal((await callRoute(placesRoute, plainRequest('DELETE', `${API}/places/${TOKEN}`))).statusCode, 405)
})

// ---------------------------------------------------------------------------
// R2-3: /files is an image store, not a web root
//
// capturesHandler checked the name shape (`^[A-Za-z0-9._-]+$`) but not the
// extension, then handed the name to the shared serveFile. Its MIME table gives
// .html/.svg/.js/.mjs/.css an active content type, so a planted document in the
// capture folder came back executable from the DSH origin. captureHandler only
// ever writes png/jpg, and the route now refuses every other extension before
// serveFile touches the file — exactly the gate `/tiles` already applies.
// ---------------------------------------------------------------------------

test('R2-3: /files refuses active content in the capture folder and serves images', async () => {
  await mkdir(CAPTURES_DIR, { recursive: true })
  const payloads = {
    'planted.html': '<script>window.DE_PWNED=1</script>',
    'planted.svg': '<svg xmlns="http://www.w3.org/2000/svg"><script>window.DE_PWNED=1</script></svg>',
    'planted.js': 'window.DE_PWNED=1',
    'planted.mjs': 'window.DE_PWNED=1',
    'planted.css': 'body{color:red}',
    // Upper case spelling: the gate must compare the extension case-insensitively.
    'UPPER.HTML': '<script>window.DE_PWNED=1</script>',
  }
  for (const [name, body] of Object.entries(payloads)) await writeFile(join(CAPTURES_DIR, name), body)
  await writeFile(join(CAPTURES_DIR, 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await writeFile(join(CAPTURES_DIR, 'shot.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
  // The provenance sidecar sits next to its image; it is disk-only data and is
  // not an image, so it must not be served either.
  await writeFile(join(CAPTURES_DIR, 'shot.png.json'), '{"schema_version":1}')

  const { prefix } = mountRoutes()
  const filesRoute = prefix(FILES_ROUTE)
  const filesUrl = (name) => `${FILES_ROUTE}/${encodeURIComponent(TOKEN)}/${name}`

  for (const name of [...Object.keys(payloads), 'shot.png.json']) {
    const res = await callRoute(filesRoute, plainRequest('GET', filesUrl(name)))
    assert.equal(res.statusCode, 404, `${name} must not be served from the capture folder`)
    assert.ok(!res.text().includes('DE_PWNED'), `no byte of ${name} may be returned`)
    assert.equal(res.headers['x-content-type-options'], 'nosniff', `${name} refusal must be inert`)
  }

  const png = await callRoute(filesRoute, plainRequest('GET', filesUrl('shot.png')))
  assert.equal(png.statusCode, 200)
  assert.equal(png.headers['content-type'], 'image/png', 'a real capture keeps its image content type')
  assert.equal(png.headers['cache-control'], 'no-store')
  assert.equal(png.headers['x-content-type-options'], 'nosniff')

  const jpg = await callRoute(filesRoute, plainRequest('GET', filesUrl('shot.jpg')))
  assert.equal(jpg.statusCode, 200)
  assert.equal(jpg.headers['content-type'], 'image/jpeg')

  // HEAD stays header-only on a real capture.
  const head = await callRoute(filesRoute, plainRequest('HEAD', filesUrl('shot.png')))
  assert.equal(head.statusCode, 200)
  assert.equal(head.text(), '')

  // The token fence and the escaped-separator refusal are unchanged: a name that
  // decodes to `../sources.json` still fails the name gate with 403.
  assert.equal((await callRoute(filesRoute, plainRequest('GET', `${FILES_ROUTE}/not-the-token/shot.png`))).statusCode, 403)
  assert.equal(
    (await callRoute(filesRoute, plainRequest('GET', `${FILES_ROUTE}/${TOKEN}/..%2Fsources.json`))).statusCode,
    403,
  )
  // An unknown image-shaped name answers like a missing file, not like a refusal.
  assert.equal((await callRoute(filesRoute, plainRequest('GET', filesUrl('missing.png')))).statusCode, 404)
})
