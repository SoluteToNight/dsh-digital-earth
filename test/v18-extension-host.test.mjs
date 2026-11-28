/**
 * S1-T1 宿主扩展服务契约：`ctx.provide('digitalEarth')` 的注册/注销，以及
 * `runCommand` / `getSelection` 对 bridge 的校验、超时默认值与透传行为。
 *
 * 两段分开验证：`apply(ctx)` 里的 bridge 是 apply 内闭包，外部无法注入，所以
 * 真实 apply() 只断言服务注册与卸载；bridge 行为用 mountExtensionService 搭配
 * 假 bridge 验证（非法 action / 空 session / 五参透传 / 错误原样传播 / 超时默认值）。
 *
 * 本文件只覆盖 S1-T1 的 Host 服务契约。S1-T6 点名的 get_selection kind 矩阵
 * （box 读 ring / point / screen / objects）是客户端归一化契约，已在
 * `test/v18-command-bridge-selection.test.mjs` 交付并锁定；Host 层只透传
 * `res.selection`，故不在此重复该矩阵。
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

// DSH_HOME 必须在 import 之前设置：constants.js 在模块加载时固化 STATE_DIR / REPORT_DIR，
// 晚一步就会写进真实用户目录。
const previousHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'dsh-de-extension-host-'))
process.env.DSH_HOME = home

const { apply } = await import(new URL('../index.js', import.meta.url).href)
const { ALLOWED_ACTIONS, mountExtensionService } = await import(
  new URL('../src/host/extension-service.js', import.meta.url).href
)
const { LOAD_TIMEOUT_MS, SCENE_TIMEOUT_MS } = await import(new URL('../src/host/constants.js', import.meta.url).href)

after(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

/** 与 Cordis 语义一致的最小 ctx：effect 立即执行并收集 disposer，provide 记录服务。 */
function createFakeCtx() {
  const disposers = []
  const provided = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return () => {}
    },
    provide(name, value) {
      const record = { name, value, active: true }
      provided.push(record)
      return () => {
        record.active = false
      }
    },
    inject() {},
    webServer: { register: () => () => {} },
    get: () => null,
  }
  return { ctx, disposers, provided }
}

/** 假 bridge：记录每次 run 的五个实参，可配置已连接会话与返回/抛错。 */
function createFakeBridge({ sessions = [], run } = {}) {
  const calls = []
  const bridge = {
    connectedSessions: () => [...sessions],
    async run(...args) {
      calls.push(args)
      return run ? run(...args) : {}
    },
  }
  return { bridge, calls }
}

function mountApi(bridge) {
  const { ctx, provided, disposers } = createFakeCtx()
  mountExtensionService(ctx, { bridge })
  const record = provided.find((entry) => entry.name === 'digitalEarth')
  assert.ok(record, 'mountExtensionService 必须 provide digitalEarth')
  return { api: record.value, record, disposers }
}

// ---------------------------------------------------------------------------
// (a) 真实 apply(ctx)：只验证注册、形状与注销（bridge 是闭包，不可注入）
// ---------------------------------------------------------------------------

test('apply() 注册 digitalEarth：version、成员、冻结与 disposer 注销', () => {
  const { ctx, disposers, provided } = createFakeCtx()
  apply(ctx)

  const record = provided.find((entry) => entry.name === 'digitalEarth')
  assert.ok(record, 'apply() 必须注册 digitalEarth 服务')
  const api = record.value

  assert.equal(api.version, '1.0')
  assert.deepEqual(Object.keys(api).sort(), ['getSelection', 'isAttached', 'runCommand', 'version'])
  assert.equal(typeof api.isAttached, 'function')
  assert.equal(typeof api.runCommand, 'function')
  assert.equal(typeof api.getSelection, 'function')
  assert.equal(Object.isFrozen(api), true)
  assert.equal(record.active, true)

  for (const dispose of disposers) dispose()
  assert.equal(record.active, false, '执行全部 disposer 后 digitalEarth 必须注销')
})

// ---------------------------------------------------------------------------
// (b) mountExtensionService + 假 bridge：action/session 校验与透传契约
// ---------------------------------------------------------------------------

test('ALLOWED_ACTIONS 与规范白名单完全一致', () => {
  assert.deepEqual([...ALLOWED_ACTIONS].sort(), [
    'draw',
    'fly',
    'get_selection',
    'inspect',
    'list',
    'load',
    'pick',
    'remove',
    'reset',
    'status',
    'visible',
  ])
  assert.equal(ALLOWED_ACTIONS.has('authorize'), false, 'authorize 是 bridge 内部动作，绝不外放')
})

test('runCommand 拒绝白名单外 action，且先于 sessionId 校验', async () => {
  const { bridge, calls } = createFakeBridge()
  const { api } = mountApi(bridge)

  await assert.rejects(api.runCommand('s1', 'authorize'), /\[invalid_action\].*authorize/)
  await assert.rejects(api.runCommand('', 'authorize'), /\[invalid_action\]/)
  await assert.rejects(api.runCommand(undefined, 'capture'), /\[invalid_action\]/)
  assert.equal(calls.length, 0, '非法 action 不得触达 bridge.run')
})

test('runCommand 拒绝空或非字符串 sessionId', async () => {
  const { bridge, calls } = createFakeBridge()
  const { api } = mountApi(bridge)

  await assert.rejects(api.runCommand('', 'status'), /\[invalid_session\]/)
  await assert.rejects(api.runCommand('   ', 'status'), /\[invalid_session\]/)
  await assert.rejects(api.runCommand(null, 'status'), /\[invalid_session\]/)
  assert.equal(calls.length, 0, '非法 session 不得触达 bridge.run')
})

test('runCommand 五参透传 bridge.run 并原样返回结果', async () => {
  const result = { ok: true, value: 1 }
  const { bridge, calls } = createFakeBridge({ run: () => result })
  const { api } = mountApi(bridge)

  const args = { lon: 1, lat: 2 }
  const controller = new AbortController()
  assert.equal(await api.runCommand('s1', 'fly', args, { signal: controller.signal }), result)

  assert.equal(calls.length, 1)
  assert.equal(calls[0].length, 5, 'bridge.run 必须收到五个实参')
  const [sessionId, action, forwardedArgs, timeoutMs, signal] = calls[0]
  assert.equal(sessionId, 's1')
  assert.equal(action, 'fly')
  assert.equal(forwardedArgs, args, 'args 必须原引用透传，不得复制')
  assert.equal(timeoutMs, SCENE_TIMEOUT_MS)
  assert.equal(signal, controller.signal)
})

test('bridge 错误原样传播：access_denied 不被包装', async () => {
  const denied = Object.assign(new Error('[access_denied] the user did not allow "D:/data". stop and report this; do not retry.'), {
    bridgeKind: 'denied',
  })
  const { bridge } = createFakeBridge({
    run: () => {
      throw denied
    },
  })
  const { api } = mountApi(bridge)

  await assert.rejects(api.runCommand('s1', 'load', { path: 'D:/data' }), (error) => {
    assert.equal(error, denied, '必须抛出同一个错误对象')
    assert.match(error.message, /^\[access_denied\]/)
    return true
  })
})

test('runCommand 默认超时：load 用 LOAD_TIMEOUT_MS，其余用 SCENE_TIMEOUT_MS，显式值优先', async () => {
  assert.equal(SCENE_TIMEOUT_MS, 20000)
  assert.equal(LOAD_TIMEOUT_MS, 40000)
  const { bridge, calls } = createFakeBridge()
  const { api } = mountApi(bridge)

  await api.runCommand('s1', 'status')
  await api.runCommand('s1', 'load', { path: 'x' })
  await api.runCommand('s1', 'fly', {}, { timeoutMs: 1200 })
  await api.runCommand('s1', 'status', {}, { timeoutMs: 0 })
  await api.runCommand('s1', 'load', { path: 'x' }, { timeoutMs: 0 })

  assert.equal(calls[0][3], 20000)
  assert.equal(calls[1][3], 40000)
  assert.equal(calls[2][3], 1200)
  assert.equal(calls[3][3], 20000, 'timeoutMs 为 0 时必须回退默认值，不得让 bridge 立即超时')
  assert.equal(calls[4][3], 40000)
})

test('getSelection：未连接返回 null 且不发命令；已连接返回 selection 并默认 5000ms', async () => {
  const detached = createFakeBridge({ sessions: [] })
  const detachedApi = mountApi(detached.bridge).api
  assert.equal(await detachedApi.getSelection('s1'), null)
  assert.equal(detached.calls.length, 0, '未连接时不得触发 bridge.run')

  const selection = { mode: 'point', polygon_wgs84: null, pick_lonlat: [116, 39, 10], capturedAt: 1 }
  const attached = createFakeBridge({ sessions: ['s1'], run: () => ({ ok: true, selection }) })
  const api = mountApi(attached.bridge).api

  assert.equal(await api.getSelection('s1'), selection, '必须返回 res.selection 原引用')
  assert.equal(await api.getSelection('s1', { timeoutMs: 0 }), selection)

  const [sessionId, action, args, timeoutMs, signal] = attached.calls[0]
  assert.equal(sessionId, 's1')
  assert.equal(action, 'get_selection')
  assert.deepEqual(args, {})
  assert.equal(timeoutMs, 5000)
  assert.equal(signal, undefined)
  assert.equal(attached.calls[1][3], 5000, 'timeoutMs 为 0 时同样回退 5000，不得立即超时')
})

test('getSelection 在 bridge 返回空结果时回退 null，并支持显式超时', async () => {
  const { bridge, calls } = createFakeBridge({ sessions: ['s1'], run: () => ({}) })
  const { api } = mountApi(bridge)
  assert.equal(await api.getSelection('s1', { timeoutMs: 800 }), null)
  assert.equal(calls[0][3], 800)
})

test('isAttached 只接受与已连接会话完全相等的字符串 id', () => {
  const { bridge } = createFakeBridge({ sessions: ['s1'] })
  const { api } = mountApi(bridge)
  assert.equal(api.isAttached('s1'), true)
  assert.equal(api.isAttached('s2'), false)
  assert.equal(api.isAttached(1), false)
  assert.equal(api.isAttached(null), false)
})
