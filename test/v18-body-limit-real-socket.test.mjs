/**
 * v1.8: an over-limit body must still answer 413 over a REAL socket.
 *
 * The fake-request unit tests cannot see this failure mode: their `destroy()` is
 * a no-op on an in-memory iterator, so a 413 written after `req.destroy()` still
 * lands in the fake response. On a real IncomingMessage, destroying the request
 * tears the socket down first and the client only sees ECONNRESET.
 *
 * These tests mount the production `registerRoutes` handlers on a real
 * `http.Server`, POST/PUT a body just over each route's limit, and require the
 * client to receive the 413 status and that route's frozen refusal body (the
 * `payload too large` literal or the `too_large` JSON contract) instead of a
 * connection reset. The existing fake-request tests keep covering the pure
 * handler behaviour.
 */
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// STATE_DIR is frozen at module load, so the throwaway DSH_HOME must exist
// before the host modules are imported (same pattern as p0/p1/p2).
const previousHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'dsh-de-v18-body-'))
process.env.DSH_HOME = home

const { registerRoutes } = await import('../src/host/routes.js')
const { MAX_BODY: MAX_VISION_BODY } = await import('../src/host/vision.js')
const {
  API,
  BRIDGE_ROUTE,
  CAPTURE_ROUTE,
  EXPORT_ROUTE,
  INJECT_ROUTE,
  INSPECT_ROUTE,
  MAX_BRIDGE_BODY,
  MAX_CAPTURE_BODY,
  MAX_EXPORT_BODY,
  MAX_INJECT_BODY,
  MAX_INSPECT_BODY,
  MAX_REPORT_BODY,
  MAX_SCENE_BODY,
  MAX_SOURCES_BODY,
  REPORT_ROUTE,
  SCENE_ROUTE,
  SOURCES_ROUTE,
  TOKEN,
} = await import('../src/host/constants.js')

// ---------------------------------------------------------------------------
// Production router on a real http.Server
// ---------------------------------------------------------------------------

const routes = []
let disposeRoutes = null
const ctx = {
  webServer: {
    register(route) {
      routes.push(route)
      return () => {}
    },
  },
  effect(callback) {
    disposeRoutes = callback()
  },
  get(name) {
    return name === 'connection' ? { requestRejection: () => undefined } : undefined
  },
}

registerRoutes(ctx, {
  allowedDirs: new Set(),
  bridge: { attach() {}, settle() {}, dispose() {} },
  directories: { list: () => [], rememberScannedDirectory() {} },
  getService: () => null,
})

/** The same exact-then-prefix matching the DSH web server applies. */
function matchRoute(pathname) {
  const exact = routes.find((route) => route.kind === 'exact' && route.path === pathname)
  if (exact !== undefined) return exact
  return routes.find(
    (route) => route.kind === 'prefix' && (pathname === route.path || pathname.startsWith(`${route.path}/`)),
  )
}

const server = http.createServer((req, res) => {
  let pathname
  try {
    pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('bad request')
    return
  }
  const route = matchRoute(pathname)
  if (route === undefined) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('no route')
    return
  }
  Promise.resolve()
    .then(() => route.handler(req, res))
    .catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('route failed')
      } else if (!res.writableEnded) {
        res.destroy()
      }
    })
})
await new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})
const port = server.address().port

after(async () => {
  if (typeof disposeRoutes === 'function') disposeRoutes()
  server.closeAllConnections?.()
  await new Promise((resolve) => server.close(resolve))
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

// ---------------------------------------------------------------------------
// Real-socket client
// ---------------------------------------------------------------------------

const errorCode = (error) => error?.code ?? error?.message ?? String(error)

/**
 * Send one request and settle on whichever happens first: a complete response or
 * a socket error. A response that never completes also counts as a failure, so a
 * regression cannot hang the suite.
 */
function send({ method = 'POST', path, body, headers = {}, timeoutMs = 60000 }) {
  return new Promise((resolve) => {
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          'content-length': String(Buffer.byteLength(body)),
          'sec-fetch-site': 'same-origin',
          ...headers,
        },
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          text += chunk
        })
        res.on('end', () => settle({ status: res.statusCode, body: text }))
        res.on('error', (error) => settle({ responseError: errorCode(error) }))
      },
    )
    req.setTimeout(timeoutMs, () => req.destroy(new Error('request timed out')))
    req.on('error', (error) => settle({ requestError: errorCode(error) }))
    req.end(body)
  })
}

/**
 * Upload one request in paced chunks, like the panel does while it streams a
 * large tileset payload. The writer stops on the first response chunk, because a
 * real client abandons the upload as soon as the refusal arrives; a server that
 * resets the socket at that moment loses the 413 instead of delivering it.
 */
function sendPaced({ path, chunk, chunks, gapMs = 2, headers = {}, timeoutMs = 60000 }) {
  return new Promise((resolve) => {
    let settled = false
    let writing = true
    const settle = (value) => {
      if (settled) return
      settled = true
      writing = false
      resolve(value)
    }
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path,
        headers: {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(chunk) * chunks),
          'sec-fetch-site': 'same-origin',
          ...headers,
        },
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (content) => {
          writing = false
          text += content
        })
        res.on('end', () => settle({ status: res.statusCode, body: text }))
        res.on('error', (error) => settle({ responseError: errorCode(error), status: res.statusCode, body: text }))
      },
    )
    req.setTimeout(timeoutMs, () => req.destroy(new Error('request timed out')))
    req.on('error', (error) => settle({ requestError: errorCode(error) }))
    let sent = 0
    const pump = () => {
      if (!writing || settled) return
      if (sent >= chunks) {
        req.end()
        return
      }
      sent += 1
      if (req.write(chunk)) setTimeout(pump, gapMs)
      else req.once('drain', () => setTimeout(pump, gapMs))
    }
    setTimeout(pump, gapMs)
  })
}

/**
 * Declare a body far past the cap, send just over the cap, then wait for the
 * refusal and finish the declared upload. This is the panel's real shape: the
 * body is still in flight when the server rejects it. A handler that destroys
 * the request while the 413 flushes resets the connection (the response never
 * lands, or the declared remainder errors), so the refusal must be delivered
 * before the request is reaped.
 */
function sendDeclaredOverflow({
  path = `${INSPECT_ROUTE}?token=${encodeURIComponent(TOKEN)}`,
  headers = { 'content-type': 'application/json', 'x-dsh-panel': '1' },
  total = MAX_INSPECT_BODY + 96 * 1024,
  first = MAX_INSPECT_BODY + 1024,
  timeoutMs = 60000,
} = {}) {
  return new Promise((resolve) => {
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path,
        headers: {
          'content-type': 'application/json',
          'sec-fetch-site': 'same-origin',
          ...headers,
          'content-length': String(total),
        },
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (content) => {
          text += content
        })
        res.on('end', () => {
          // Finish the upload the declaration promised; a lingering server
          // accepts it instead of resetting the connection.
          req.once('error', () => {})
          try {
            req.write('y'.repeat(total - first))
            req.end()
          } catch (error) {
            settle({ tailError: errorCode(error), status: res.statusCode, body: text })
            return
          }
          settle({ status: res.statusCode, body: text })
        })
        res.on('error', (error) => settle({ responseError: errorCode(error), status: res.statusCode, body: text }))
      },
    )
    req.setTimeout(timeoutMs, () => req.destroy(new Error('request timed out')))
    req.on('error', (error) => settle({ requestError: errorCode(error) }))
    req.write('x'.repeat(first))
  })
}

/** One chunk past the cap, so the handler's `>` comparison has to fire. */
const oversize = (limit) => 'x'.repeat(limit + 1024)

async function expectPayloadTooLarge({ label, method, path, limit }) {
  const answer = await send({ method, path, body: oversize(limit) })
  assert.equal(answer.requestError, undefined, `${label}: 超限请求不能以客户端错误结束（回归时是 ECONNRESET）`)
  assert.equal(answer.responseError, undefined, `${label}: 响应不能中途断开`)
  assert.equal(answer.status, 413, `${label}: 客户端必须收到 413，而不是连接重置`)
  assert.equal(answer.body, 'payload too large', `${label}: 413 响应体必须保留原字面串`)
  return answer
}

// ---------------------------------------------------------------------------
// 1) Every bounded POST/PUT gate answers 413 on a real socket
// ---------------------------------------------------------------------------

test('v18 报告门：超过 MAX_REPORT_BODY 的真实 socket 请求收到 413，而不是 ECONNRESET', async () => {
  await expectPayloadTooLarge({ label: 'report', path: `${REPORT_ROUTE}/${TOKEN}`, limit: MAX_REPORT_BODY })
})

test('v18 取证导出包门：超过 MAX_EXPORT_BODY 的真实 socket 请求收到 413', async () => {
  await expectPayloadTooLarge({ label: 'export', path: `${EXPORT_ROUTE}/${TOKEN}`, limit: MAX_EXPORT_BODY })
})

test('v18 截图门：超过 MAX_CAPTURE_BODY 的真实 socket 请求收到 413', async () => {
  await expectPayloadTooLarge({
    label: 'capture',
    path: `${CAPTURE_ROUTE}?token=${encodeURIComponent(TOKEN)}`,
    limit: MAX_CAPTURE_BODY,
  })
})

test('v18 快照门：超过 MAX_SCENE_BODY 的 PUT 在真实 socket 上收到 413', async () => {
  await expectPayloadTooLarge({
    label: 'scene',
    method: 'PUT',
    path: `${SCENE_ROUTE}/${TOKEN}?session=v18-real-socket`,
    limit: MAX_SCENE_BODY,
  })
})

test('v18 源目录门：超过 MAX_SOURCES_BODY 的 PUT 在真实 socket 上收到 413', async () => {
  await expectPayloadTooLarge({ label: 'sources', method: 'PUT', path: `${SOURCES_ROUTE}/${TOKEN}`, limit: MAX_SOURCES_BODY })
})

test('v18 注入门：超过 MAX_INJECT_BODY 的真实 socket 请求收到 413', async () => {
  await expectPayloadTooLarge({ label: 'inject', path: `${INJECT_ROUTE}/${TOKEN}`, limit: MAX_INJECT_BODY })
})

test('v18 命令桥 ack 门：超过 MAX_BRIDGE_BODY 的真实 socket 请求收到 413', async () => {
  await expectPayloadTooLarge({
    label: 'bridge',
    path: `${BRIDGE_ROUTE}?token=${encodeURIComponent(TOKEN)}`,
    limit: MAX_BRIDGE_BODY,
  })
})

// inspect 门答的是契约 JSON（fetch.js: too_large -> 413），不是 report 系的
// `payload too large` 字面串，所以单独断言 status + body.code。
test('v18 体检门：超过 MAX_INSPECT_BODY 的真实 socket 请求收到 413 + too_large 契约体', async () => {
  const answer = await send({
    path: `${INSPECT_ROUTE}?token=${encodeURIComponent(TOKEN)}`,
    body: oversize(MAX_INSPECT_BODY),
    // sec-fetch-site: same-origin 由 send() 的默认头提供；inspect 还要求面板头。
    headers: { 'x-dsh-panel': '1' },
  })
  assert.equal(answer.requestError, undefined, 'inspect: 超限请求不能以客户端错误结束（回归时是 ECONNRESET）')
  assert.equal(answer.responseError, undefined, 'inspect: 响应不能中途断开')
  assert.equal(answer.status, 413, 'inspect: 客户端必须收到 413，而不是连接重置')
  const payload = JSON.parse(answer.body)
  assert.equal(payload.ok, false)
  assert.equal(payload.code, 'too_large')
})

// The one-shot body above completes before the server answers, so it cannot see
// the failure mode this test is about: a request that is still uploading when the
// 413 is written. Destroying the request there turns the close into a TCP reset
// and the client loses the refusal (ECONNRESET). Pace the body and repeat it:
// removing the request-lifetime handling makes this fail instead of racing.
test('v18 体检门：慢速分块上传超限时 413 仍然完整到达（上传未结束也不 reset）', async () => {
  for (let round = 0; round < 3; round++) {
    const answer = await sendPaced({
      path: `${INSPECT_ROUTE}?token=${encodeURIComponent(TOKEN)}`,
      chunk: 'x'.repeat(32 * 1024),
      chunks: 6, // 192 KiB, three times the 64 KiB cap
      gapMs: 2,
      headers: { 'x-dsh-panel': '1' },
    })
    assert.equal(answer.requestError, undefined, `inspect round ${round}: 超限上传不能以客户端错误结束（回归时是 ECONNRESET）`)
    assert.equal(answer.responseError, undefined, `inspect round ${round}: 413 响应不能中途断开`)
    assert.equal(answer.status, 413, `inspect round ${round}: 必须收到 413，而不是连接重置`)
    assert.equal(JSON.parse(answer.body).code, 'too_large', `inspect round ${round}: 413 必须保留 too_large 契约体`)
  }
})

// The declared length is 96 KiB past the cap while only 64 KiB + 1 KiB has been
// written. The handler must answer 413 without resetting a request whose body
// is still in flight; repeat it, because a premature destroy races the flush.
test('v18 体检门：声明长度超限且上传仍在途时，413 不能被连接重置吞掉', async () => {
  for (let round = 0; round < 5; round++) {
    const answer = await sendDeclaredOverflow()
    assert.equal(answer.requestError, undefined, `inspect round ${round}: 超限上传不能以 ECONNRESET/EPIPE 结束`)
    assert.equal(answer.responseError, undefined, `inspect round ${round}: 413 响应不能中途断开`)
    assert.equal(answer.tailError, undefined, `inspect round ${round}: 收到 413 后剩余的声明上传必须还能排空`)
    assert.equal(answer.status, 413, `inspect round ${round}: 必须收到 413，而不是连接重置`)
    assert.equal(JSON.parse(answer.body).code, 'too_large', `inspect round ${round}: 413 必须保留 too_large 契约体`)
  }
})

// ---------------------------------------------------------------------------
// 2) The vision gate answers its frozen too_large contract on a real socket
// ---------------------------------------------------------------------------

// Regression: the gate read the body with `for await (...)` and threw on the
// first over-limit chunk. Leaving the iterator destroyed the request before the
// 413 could flush, while `res.once('close', cancel)` aborted the controller, so
// the client saw 422 `cancelled` or ECONNRESET instead of too_large. The abort
// race was timing-dependent, so one green round proves nothing: repeat it.
test('v18 视觉门：每一轮超过 MAX_VISION_BODY 的真实 socket 请求都收到 413 + too_large', async () => {
  assert.equal(MAX_VISION_BODY, 2_200_000, '2.2MB 上限是冻结契约，不得为修复而放宽')
  for (let round = 0; round < 5; round++) {
    const answer = await send({
      path: `${API}/vision/${TOKEN}`,
      body: oversize(MAX_VISION_BODY),
      headers: { 'x-dsh-panel': 'vision' },
    })
    assert.equal(answer.requestError, undefined, `vision round ${round}: 不得以客户端错误结束（回归时是 ECONNRESET）`)
    assert.equal(answer.responseError, undefined, `vision round ${round}: 响应不能中途断开`)
    assert.equal(answer.status, 413, `vision round ${round}: 必须是 413，而不是 422 cancelled`)
    assert.deepEqual(
      JSON.parse(answer.body),
      { ok: false, code: 'too_large', next: 'retake' },
      `vision round ${round}: 413 必须保留 too_large 契约体`,
    )
  }
  // Exactly at the cap is not over it: the body reaches JSON.parse and fails there.
  const boundary = await send({
    path: `${API}/vision/${TOKEN}`,
    body: 'x'.repeat(MAX_VISION_BODY),
    headers: { 'x-dsh-panel': 'vision' },
  })
  assert.equal(boundary.requestError, undefined, 'vision boundary: 恰好等于上限的请求必须走完')
  assert.equal(boundary.status, 400, 'vision boundary: 恰好等于上限不算超限')
  assert.equal(JSON.parse(boundary.body).code, 'invalid_request')
})

// The one-shot body above is fully on the wire before the server answers, so it
// cannot see the failure mode that matters for the panel: a vision crop still
// uploading when the 2.2 MB cap is crossed. Reaping the request at that moment
// resets the connection and the client loses the 413 (ECONNRESET) — the same
// failure the inspect gate fixed by lingering. Pace the body and repeat it.
test('v18 视觉门：慢速分块上传超限时 413 仍然完整到达（上传未结束也不 reset）', async () => {
  const chunk = 'x'.repeat(64 * 1024)
  const chunks = Math.ceil((MAX_VISION_BODY + 256 * 1024) / chunk.length)
  for (let round = 0; round < 3; round++) {
    const answer = await sendPaced({
      path: `${API}/vision/${TOKEN}`,
      chunk,
      chunks,
      gapMs: 2,
      headers: { 'x-dsh-panel': 'vision' },
    })
    assert.equal(answer.requestError, undefined, `vision round ${round}: 超限上传不能以客户端错误结束（回归时是 ECONNRESET）`)
    assert.equal(answer.responseError, undefined, `vision round ${round}: 413 响应不能中途断开`)
    assert.equal(answer.status, 413, `vision round ${round}: 必须收到 413，而不是连接重置`)
    assert.deepEqual(
      JSON.parse(answer.body),
      { ok: false, code: 'too_large', next: 'retake' },
      `vision round ${round}: 413 必须保留 too_large 契约体`,
    )
  }
})

// Declared length is 96 KiB past the vision cap while only cap + 1 KiB has been
// written. The gate must answer 413 and keep the request drainable instead of
// resetting an upload that is still in flight; repeat because a premature
// destroy races the response flush.
test('v18 视觉门：声明长度超限且上传仍在途时，413 不能被连接重置吞掉', async () => {
  for (let round = 0; round < 5; round++) {
    const answer = await sendDeclaredOverflow({
      path: `${API}/vision/${TOKEN}`,
      headers: { 'content-type': 'application/json', 'x-dsh-panel': 'vision' },
      total: MAX_VISION_BODY + 96 * 1024,
      first: MAX_VISION_BODY + 1024,
    })
    assert.equal(answer.requestError, undefined, `vision round ${round}: 超限上传不能以 ECONNRESET/EPIPE 结束`)
    assert.equal(answer.responseError, undefined, `vision round ${round}: 413 响应不能中途断开`)
    assert.equal(answer.tailError, undefined, `vision round ${round}: 收到 413 后剩余的声明上传必须还能排空`)
    assert.equal(answer.status, 413, `vision round ${round}: 必须收到 413，而不是连接重置`)
    assert.deepEqual(
      JSON.parse(answer.body),
      { ok: false, code: 'too_large', next: 'retake' },
      `vision round ${round}: 413 必须保留 too_large 契约体`,
    )
  }
})

// ---------------------------------------------------------------------------
// 2.5) The selection-question gate shares the same bounded reader
// ---------------------------------------------------------------------------

// The panel posts its question JSON through a 2.2 MB cap. It used to read with
// `for await (...)` and return from inside the loop, which destroys an
// IncomingMessage whose upload is still in flight: a real browser then lost the
// 413 and showed `Failed to fetch` (UI surfaced delivery_unknown instead of
// too_large/retake). The shared event reader must deliver the frozen contract.
test('v18 选区提问门：超过 2.2 MB 的真实 socket 请求收到 413 + too_large', async () => {
  for (let round = 0; round < 3; round++) {
    const answer = await send({
      path: `${API}/selection-question/${TOKEN}`,
      body: 'x'.repeat(3 * 1024 * 1024),
      headers: { 'x-dsh-panel': 'selection-question' },
    })
    assert.equal(answer.requestError, undefined, `question round ${round}: 不得以客户端错误结束（回归时是 ECONNRESET/Failed to fetch）`)
    assert.equal(answer.responseError, undefined, `question round ${round}: 响应不能中途断开`)
    assert.equal(answer.status, 413, `question round ${round}: 必须是 413，而不是连接错误`)
    assert.deepEqual(
      JSON.parse(answer.body),
      { ok: false, code: 'too_large', next: 'retake' },
      `question round ${round}: 413 必须保留 too_large 契约体`,
    )
  }
})

// A body that is still uploading when the cap is crossed is the panel's real
// shape. Reaping the request at that moment resets the socket and the client
// loses the refusal; the linger drain must keep the 413 deliverable.
test('v18 选区提问门：慢速分块上传超限时 413 仍然完整到达（上传未结束也不 reset）', async () => {
  const chunk = 'x'.repeat(64 * 1024)
  const chunks = Math.ceil((3 * 1024 * 1024) / chunk.length)
  for (let round = 0; round < 3; round++) {
    const answer = await sendPaced({
      path: `${API}/selection-question/${TOKEN}`,
      chunk,
      chunks,
      gapMs: 2,
      headers: { 'x-dsh-panel': 'selection-question' },
    })
    assert.equal(answer.requestError, undefined, `question round ${round}: 超限上传不能以客户端错误结束（回归时是 ECONNRESET）`)
    assert.equal(answer.responseError, undefined, `question round ${round}: 413 响应不能中途断开`)
    assert.equal(answer.status, 413, `question round ${round}: 必须收到 413，而不是连接重置`)
    assert.deepEqual(
      JSON.parse(answer.body),
      { ok: false, code: 'too_large', next: 'retake' },
      `question round ${round}: 413 必须保留 too_large 契约体`,
    )
  }
})

// ---------------------------------------------------------------------------
// 3) Control: the cap is the only reason for 413
// ---------------------------------------------------------------------------

test('v18 真实 socket 对照：小 body 继续走 JSON 解析，恰好等于上限不触发 413', async () => {
  const small = await send({ path: `${REPORT_ROUTE}/${TOKEN}`, body: '{broken' })
  assert.equal(small.requestError, undefined)
  assert.equal(small.status, 400, '小 body 必须进入 handler 的 400 分支，证明路由真实可达')
  assert.equal(small.body, 'invalid json')

  const boundary = await send({ path: `${INJECT_ROUTE}/${TOKEN}`, body: 'y'.repeat(MAX_INJECT_BODY) })
  assert.equal(boundary.requestError, undefined)
  assert.equal(boundary.status, 400, '恰好等于上限不算超限')
  assert.equal(boundary.body, 'invalid json')
})
