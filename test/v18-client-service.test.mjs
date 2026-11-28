/**
 * v1.8 client extension service registration (Stage 1 / S1-T4, gate S1-T6).
 *
 * `plugin.apply` must publish the frozen `digitalEarthClient` service LAST — after
 * the six Agent tool rows — inside `ctx.effect`, so a hot reload disposes the old
 * service before the new one lands (Cordis rejects a duplicate `provide`).
 *
 * `test/helpers/render-smoke.mjs` fake ctx has no `provide`, so the registration
 * is guarded: a host without that method must still mount every slot/tool row.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const { apply, inject } = await import('../src/client/plugin.js')

const SERVICE = 'digitalEarthClient'
const SERVICE_LABEL = 'digital-earth: client extension service'
const TOP_LEVEL_INJECT = ['slots', 'uiWorkspace', 'locale', 'theme']
const TOOL_KEYS = [
  'earth_scene',
  'earth_capture',
  'earth_draw',
  'earth_measure',
  'earth_analyze',
  'earth_shader',
  'earth_extract',
]
const SERVICE_METHODS = [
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

/** Minimal Cordis stand-in: records effects, provides and slot registrations. */
function makeCtx({ withProvide = true } = {}) {
  const provided = new Map()
  const provides = []
  const effects = []
  const registrations = []
  const sequence = []

  const ctx = {
    // Runs the body immediately (Cordis does this at load) and keeps the disposer.
    effect: (factory, label) => {
      const disposer = factory()
      effects.push({ label, disposer })
      return disposer
    },
    // Optional dependency: an absent scope must not block apply.
    inject: () => {},
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject: (name, factory) => {
        const result = factory()
        // Generators register lazily; drain them the way the host does.
        if (result && typeof result[Symbol.iterator] === 'function' && typeof result.next === 'function') {
          for (const entry of result) void entry
        }
      },
      register: (options) => {
        registrations.push(options)
        sequence.push(`slot:${options.name}:${options.key ?? options.id ?? ''}`)
        return { dispose() {} }
      },
    },
  }

  if (withProvide) {
    ctx.provide = (name, value) => {
      if (provided.has(name)) throw new Error(`[already_provided] ${name}`)
      provided.set(name, value)
      provides.push({ name, value })
      sequence.push(`provide:${name}`)
      return () => {
        provided.delete(name)
      }
    }
  }

  return { ctx, provided, provides, effects, registrations, sequence }
}

test('apply：末尾用 ctx.effect 提供 digitalEarthClient，版本与 12 方法、冻结', () => {
  const harness = makeCtx()
  apply(harness.ctx)

  assert.equal(harness.provides.length, 1, 'apply 必须恰好提供一次 digitalEarthClient')
  const [{ name, value }] = harness.provides
  assert.equal(name, SERVICE)
  assert.equal(value.version, '1.0')
  assert.ok(Object.isFrozen(value), '服务对象必须冻结')
  assert.deepEqual(
    SERVICE_METHODS.filter((method) => typeof value[method] === 'function'),
    SERVICE_METHODS,
    '12 个服务方法必须齐全',
  )
  assert.equal(Object.keys(value).length, SERVICE_METHODS.length + 1, '只允许 version + 12 个方法')

  // The effect label is what a host prints when the registration throws.
  const effect = harness.effects.find((entry) => entry.label === SERVICE_LABEL)
  assert.ok(effect, `缺少 ctx.effect 标签 ${SERVICE_LABEL}`)
  assert.equal(typeof effect.disposer, 'function', 'effect 必须拿到 provide 返回的 disposer')

  // Registered after the seven Agent tool rows, and none of them moved.
  const provideAt = harness.sequence.indexOf(`provide:${SERVICE}`)
  const lastToolAt = harness.sequence.lastIndexOf('slot:tool.call.toolview:earth_extract')
  assert.ok(lastToolAt >= 0, '七个 toolview 行必须仍被注册')
  assert.ok(provideAt > lastToolAt, 'provide 必须位于 7 个 toolview 注册之后')
  assert.equal(
    harness.sequence.at(-1),
    `provide:${SERVICE}`,
    'provide 必须是 apply 的最后一个注册动作',
  )
  assert.deepEqual(
    harness.registrations.filter((row) => row.name === 'tool.call.toolview').map((row) => row.key),
    TOOL_KEYS,
    'toolview 注册顺序不得改变',
  )
})

test('apply：执行 effect disposer 注销服务，随后可再次 apply（热重载）', () => {
  const harness = makeCtx()
  apply(harness.ctx)
  assert.ok(harness.provided.has(SERVICE))

  const effect = harness.effects.find((entry) => entry.label === SERVICE_LABEL)
  effect.disposer()
  assert.equal(harness.provided.has(SERVICE), false, 'disposer 必须注销服务')

  assert.doesNotThrow(() => apply(harness.ctx), '注销后同名服务必须能重新 provide')
  assert.equal(harness.provides.length, 2)
  assert.equal(harness.provided.get(SERVICE).version, '1.0')
})

test('apply：宿主缺少 ctx.provide 时不抛错，槽位与工具行照常注册', () => {
  const harness = makeCtx({ withProvide: false })
  assert.equal(harness.ctx.provide, undefined)

  assert.doesNotThrow(() => apply(harness.ctx))
  assert.equal(harness.provides.length, 0)

  const names = harness.registrations.map((row) => row.name)
  assert.ok(names.includes('sidebar.panellist'))
  assert.ok(names.includes('main'))
  assert.ok(names.includes('conversation.session.header.utilities'))
  assert.deepEqual(
    harness.registrations.filter((row) => row.name === 'tool.call.toolview').map((row) => row.key),
    TOOL_KEYS,
  )
})

test('顶层 inject：仍为四项且不包含 digitalEarthClient', () => {
  assert.deepEqual([...inject], TOP_LEVEL_INJECT)
  assert.equal(inject.length, 4)
  assert.ok(!inject.includes(SERVICE), '服务由 ctx.provide 发布，不得进入顶层 inject')
})
