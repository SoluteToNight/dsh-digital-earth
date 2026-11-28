/**
 * v1.8 SSRF regression: the remote proxy and the inspector must resolve a
 * hostname before fetching, not just compare its spelling.
 *
 * `blockedHost` only matches literal hostnames (`localhost`, `.local`,
 * `127.0.0.1`, `0x7f000001`, dotted private IPv4). A public wildcard DNS name
 * such as `127.0.0.1.nip.io` resolves to loopback but passed that check, so the
 * DSH host process fetched the private target and streamed it back to the page
 * with HTTP 200. `blockedHostAsync` adds the A/AAAA lookup, and every outbound
 * path (proxy + inspector) now awaits it before its first `fetch`.
 *
 * Every lookup is injected: these tests never touch real DNS or the network.
 * DSH_HOME is redirected before importing host modules because constants.js
 * freezes the state paths at import time.
 *
 * Residual risk (documented, not fixed here): there is no fetch dispatcher that
 * pins the checked address, so the connection resolves the hostname a second
 * time. A resolver that changes its answer between the guard and the fetch can
 * still win; the guard narrows that window but cannot close it.
 */
import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

const previousHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'dsh-de-ssrf-'))
process.env.DSH_HOME = home

const { blockedHost, blockedHostAsync, toB64 } = await import(new URL('../src/host/paths.js', import.meta.url).href)
const { registerRoutes } = await import(new URL('../src/host/routes.js', import.meta.url).href)
const { InspectError, inspectFetchRemote } = await import(new URL('../src/host/inspect/fetch.js', import.meta.url).href)
const { analyzeTileset } = await import(new URL('../src/host/inspect/analyze.js', import.meta.url).href)
const { REMOTE_ROUTE, TOKEN } = await import(new URL('../src/host/constants.js', import.meta.url).href)

after(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

/** A lookup stub that always answers with one address. Records every call. */
function answerWith(address, family = address.includes(':') ? 6 : 4) {
  const calls = []
  const lookup = async (hostname, options) => {
    calls.push({ hostname, options })
    return [{ address, family }]
  }
  lookup.calls = calls
  return lookup
}

/** Minimal response double: a real Writable plus writeHead, as in v152-security. */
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
  req.method = 'GET'
  req.url = url
  req.headers = headers
  req.destroy = () => {
    req.destroyed = true
  }
  return req
}

/** Mount the production router with an injected DNS lookup (offline seam). */
function mountRoutes(lookup) {
  const routes = []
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
    allowedDirs: new Set(),
    bridge: { dispose() {} },
    directories: { list: () => [], rememberScannedDirectory() {} },
    lookup,
  })
  return routes.find((route) => route.kind === 'prefix' && route.path === REMOTE_ROUTE)
}

async function callRoute(route, request) {
  assert.ok(route, 'the remote proxy route must be registered')
  const res = fakeResponse()
  const ended = new Promise((resolve) => res.once('end', resolve))
  await route.handler(request, res)
  await ended
  return res
}

const proxyUrl = (origin, rel) => `${REMOTE_ROUTE}/${encodeURIComponent(TOKEN)}/${encodeURIComponent(toB64(origin))}/${rel}`

/** Run `run` with a counting `globalThis.fetch` stub, restoring it afterwards. */
async function withFetchStub(stub, run) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options })
    return stub(url, options)
  }
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

// ---------------------------------------------------------------------------
// blockedHostAsync: literal check first, then every resolved address
// ---------------------------------------------------------------------------

test('blockedHostAsync rejects 127.0.0.1.nip.io when DNS answers loopback', async () => {
  const lookup = answerWith('127.0.0.1')
  assert.equal(await blockedHostAsync('http://127.0.0.1.nip.io:8080', { lookup }), true)
  assert.equal(lookup.calls.length, 1, 'the hostname must actually be resolved')
  assert.equal(lookup.calls[0].hostname, '127.0.0.1.nip.io')
  assert.deepEqual(lookup.calls[0].options, { all: true }, 'A and AAAA answers are requested together')
})

test('blockedHostAsync rejects DNS answers in private, link-local and reserved ranges', async () => {
  for (const address of ['10.0.0.5', '172.20.3.4', '192.168.1.10', '100.64.0.10', '169.254.169.254', '0.0.0.0', '224.0.0.1', '255.255.255.255']) {
    assert.equal(await blockedHostAsync('http://wildcard.example.com', { lookup: answerWith(address) }), true, `${address} must be refused`)
  }
  for (const address of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:10.0.0.5', '::ffff:7f00:1', '2002:7f00:1::']) {
    assert.equal(await blockedHostAsync('http://wildcard.example.com', { lookup: answerWith(address) }), true, `${address} must be refused`)
  }
})

test('blockedHostAsync allows a hostname that resolves only to public addresses', async () => {
  assert.equal(await blockedHostAsync('https://tiles.example.com/tileset.json', { lookup: answerWith('93.184.216.34') }), false)
  assert.equal(await blockedHostAsync('https://tiles.example.com/tileset.json', { lookup: answerWith('2606:2800:220:1::1') }), false)
})

test('blockedHostAsync rejects when any of several answers is private', async () => {
  const lookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '10.0.0.5', family: 4 },
  ]
  assert.equal(await blockedHostAsync('http://mixed.example.com', { lookup }), true)
})

test('blockedHostAsync fails closed when the lookup throws or returns nothing', async () => {
  const failing = async () => {
    throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
  }
  assert.equal(await blockedHostAsync('http://unresolvable.example.com', { lookup: failing }), true)
  assert.equal(await blockedHostAsync('http://empty.example.com', { lookup: async () => [] }), true)
  assert.equal(await blockedHostAsync('not a url', { lookup: failing }), true)
  assert.equal(await blockedHostAsync('ftp://files.example.com', { lookup: answerWith('93.184.216.34') }), true)
})

test('literal hosts stay refused without ever calling the lookup', async () => {
  const lookup = async () => {
    throw new Error('the lookup must not be reached for a literal host')
  }
  for (const literal of ['http://localhost:5173', 'http://api.localhost', 'http://127.0.0.1:5173', 'http://0x7f000001:5173', 'http://2130706433', 'http://[::1]:5173', 'http://169.254.169.254']) {
    assert.equal(await blockedHostAsync(literal, { lookup }), true, `${literal} must be refused as a literal`)
  }
})

test('the synchronous blockedHost keeps its literal-only semantics', () => {
  // The gap the async guard closes: a DNS name that only *resolves* to loopback
  // is invisible to the spelling check.
  assert.equal(blockedHost('http://127.0.0.1.nip.io'), false)
  assert.equal(blockedHost('http://localhost'), true)
  assert.equal(blockedHost('http://127.0.0.1'), true)
  assert.equal(blockedHost('http://0x7f000001'), true)
  assert.equal(blockedHost('https://tiles.example.com/tileset.json'), false)
})

// ---------------------------------------------------------------------------
// remoteHandler: the proxy must refuse before its first fetch
// ---------------------------------------------------------------------------

test('remote proxy returns 403 and never fetches when the origin resolves private', async () => {
  const route = mountRoutes(answerWith('127.0.0.1'))
  await withFetchStub(
    async () => new Response('SSRF-LEAK', { status: 200 }),
    async (calls) => {
      const res = await callRoute(route, fakeRequest(proxyUrl('http://127.0.0.1.nip.io:9', 'tileset.json')))
      assert.equal(res.statusCode, 403)
      assert.equal(res.text(), 'forbidden')
      assert.equal(calls.length, 0, 'a denied host must never reach fetch')
    },
  )
})

test('remote proxy re-checks the final URL and refuses a lookup that turns private', async () => {
  let resolved = 0
  const lookup = async () => {
    resolved += 1
    return resolved === 1 ? [{ address: '93.184.216.34', family: 4 }] : [{ address: '10.0.0.5', family: 4 }]
  }
  const route = mountRoutes(lookup)
  await withFetchStub(
    async () => new Response('SSRF-LEAK', { status: 200 }),
    async (calls) => {
      const res = await callRoute(route, fakeRequest(proxyUrl('http://rebind.example.com:9', 'tileset.json')))
      assert.equal(res.statusCode, 403)
      assert.equal(res.text(), 'forbidden')
      assert.equal(calls.length, 0, 'the second guard runs before fetch')
      assert.equal(resolved, 2, 'origin and final target are both checked')
    },
  )
})

test('remote proxy still proxies a host that resolves public', async () => {
  const route = mountRoutes(answerWith('93.184.216.34'))
  await withFetchStub(
    async () => new Response('{"asset":{"version":"1.1"}}', { status: 200, headers: { 'content-type': 'application/json' } }),
    async (calls) => {
      const res = await callRoute(route, fakeRequest(proxyUrl('https://tiles.example.com', 'tileset.json')))
      assert.equal(res.statusCode, 200, res.text())
      assert.equal(res.text(), '{"asset":{"version":"1.1"}}')
      assert.equal(calls.length, 1)
      assert.equal(calls[0].url, 'https://tiles.example.com/tileset.json')
      assert.equal(calls[0].options.redirect, 'manual', 'redirect refusal is preserved')
    },
  )
})

// ---------------------------------------------------------------------------
// inspector: the same guard covers the data-health paths
// ---------------------------------------------------------------------------

test('inspectFetchRemote refuses a resolve-to-private host before fetching', async () => {
  await withFetchStub(
    async () => new Response('SSRF-LEAK', { status: 200 }),
    async (calls) => {
      await assert.rejects(
        inspectFetchRemote('http://127.0.0.1.nip.io/tileset.json', Date.now() + 5000, 'GET', { lookup: answerWith('127.0.0.1') }),
        (error) => error instanceof InspectError && error.code === 'forbidden',
      )
      assert.equal(calls.length, 0, 'the inspector must not fetch a private resolution')
    },
  )
})

test('analyzeTileset refuses a remote source that resolves private before fetching', async () => {
  await withFetchStub(
    async () => new Response('SSRF-LEAK', { status: 200 }),
    async (calls) => {
      await assert.rejects(
        analyzeTileset({ kind: 'remote', url: 'http://127.0.0.1.nip.io/tileset.json' }, { lookup: answerWith('169.254.169.254') }),
        (error) => error instanceof InspectError && error.code === 'forbidden',
      )
      assert.equal(calls.length, 0, 'the analyser must not fetch a private resolution')
    },
  )
})
