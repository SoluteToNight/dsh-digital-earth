/**
 * v1.8 extension slots (Stage 1 / S1-T5).
 *
 * The two hosts are the only place downstream UI contributions enter the panel:
 * overlays stack above the Cesium canvas (`.mv-ext-overlay`, z-index 8) and
 * tools sections append to the tools card. Both are purely presentational — a
 * downstream component receives exactly `{ surfaceId, sessionId, docked, t }`,
 * never the Cordis context — and both render nothing while the registry is empty
 * (an `inset:0` empty overlay would swallow the whole canvas).
 *
 * The modules are executed with the local React stub, whose
 * `useSyncExternalStore` returns `undefined`; the registry hooks fall back to a
 * frozen empty snapshot, which is exactly the zero-registration path.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

import { readRepoFile } from './helpers/source.mjs'

register('./helpers/react-stub-loader.mjs', import.meta.url)

const { CanvasOverlayHost, ToolsExtensionHost, renderOverlayRows, renderToolsSections } = await import(
  '../src/client/ui/extension-slots.js'
)

const Alpha = () => null
const Beta = () => null
const PROPS = { surfaceId: 'surface-1', sessionId: null, docked: true, t: (key) => key }
/** The fixed contract from stage-3: `{ surfaceId, sessionId, docked, t }`. */
const FIXED_PROPS = ['docked', 'sessionId', 'surfaceId', 't']

test('扩展覆盖层 CSS：两条精确规则写在面板样式表内，z-index 正好 8', () => {
  const css = readRepoFile('src/client/ui/css.js')
  const container = '.mv-ext-overlay{position:absolute;inset:0;z-index:8;pointer-events:none}'
  const children = '.mv-ext-overlay>*{pointer-events:auto}'
  assert.ok(css.includes(container), '缺少覆盖层容器规则原文')
  assert.ok(css.includes(children), '缺少覆盖层子元素指针规则原文')

  // Both rules must live inside the `CSS` template literal that is injected into
  // the panel; a separate export would never reach the stylesheet.
  const toolCssAt = css.indexOf('const TOOL_CSS')
  assert.ok(toolCssAt > 0, 'CSS 模板字面量之后应有 TOOL_CSS')
  for (const rule of [container, children]) {
    const at = css.indexOf(rule)
    assert.ok(at > 0 && at < toolCssAt, `${rule} 必须位于 CSS 模板字面量内`)
  }

  // 8 sits above the attribution lines (6) and below the right stack (9), the top
  // bar (10), menus (20), modal (30) and toast (40).
  const z = (selector) => {
    const match = css.match(new RegExp(selector.replaceAll('.', '\\.').replace('*', '\\*') + '\\{[^}]*z-index:([^;}\\s]+)'))
    assert.ok(match, `缺少 ${selector} 的 z-index`)
    if (/^-?\d+$/.test(match[1])) return Number(match[1])
    const varRef = match[1].match(/^var\((--[^)]+)\)$/)
    if (varRef) {
      const token = css.match(new RegExp(`${varRef[1]}:(-?\\d+)`))
      assert.ok(token, `缺少 ${varRef[1]} 定义`)
      return Number(token[1])
    }
    if (match[1] === 'auto' && selector === '.mv-right') {
      const child = css.match(/\.mv-right>\*\{[^}]*z-index:var\((--[^)]+)\)/)
      assert.ok(child, '缺少 .mv-right>* 的 z-index 变量')
      const token = css.match(new RegExp(`${child[1]}:(-?\\d+)`))
      assert.ok(token, `缺少 ${child[1]} 定义`)
      return Number(token[1])
    }
    assert.fail(`${selector} 的 z-index 非数值：${match[1]}`)
  }
  assert.equal(z('.mv-ext-overlay'), 8)
  for (const below of ['.mv-attr', '.mv-credits']) assert.ok(z(below) < 8, `${below} 必须低于扩展覆盖层`)
  for (const above of ['.mv-right', '.mv-top', '.mv-menu-panel', '.mv-modal', '.mv-toast']) {
    assert.ok(z(above) > 8, `${above} 必须高于扩展覆盖层`)
  }
})

test('renderOverlayRows：空/非数组返回 null，两行时按契约创建覆盖层子项', () => {
  assert.equal(renderOverlayRows([], PROPS), null)
  assert.equal(renderOverlayRows(undefined, PROPS), null)
  assert.equal(renderOverlayRows(null, PROPS), null)
  assert.equal(renderOverlayRows('rows', PROPS), null)

  const element = renderOverlayRows(
    [
      { id: 'alpha', component: Alpha },
      { id: 'beta', component: Beta },
    ],
    PROPS,
  )
  assert.ok(element)
  assert.equal(element.type, 'div')
  assert.equal(element.props.className, 'mv-ext-overlay')
  assert.equal(element.children.length, 2)
  const [first, second] = element.children
  assert.equal(first.type, Alpha)
  assert.equal(second.type, Beta)
  assert.equal(first.props.key, 'alpha')
  assert.equal(second.props.key, 'beta')
  for (const child of [first, second]) {
    for (const key of FIXED_PROPS) assert.equal(child.props[key], PROPS[key], `下游组件应收到 ${key}`)
    // No extra props (notably no Cordis context) may leak downstream.
    assert.deepEqual(Object.keys(child.props).sort(), ['docked', 'key', 'sessionId', 'surfaceId', 't'])
  }
})

test('renderToolsSections：空返回 null，两行时每个分组带标题与 body 组件', () => {
  assert.equal(renderToolsSections([], PROPS), null)
  assert.equal(renderToolsSections(undefined, PROPS), null)
  assert.equal(renderToolsSections(null, PROPS), null)

  const element = renderToolsSections(
    [
      { id: 'alpha', title: 'Alpha group', component: Alpha },
      { id: 'beta', title: 'Beta group', component: Beta },
    ],
    PROPS,
  )
  assert.ok(element)
  assert.equal(element.props, null, '分组父级应是 Fragment（无 props）')
  assert.equal(element.children.length, 2)
  const groups = [
    [element.children[0], 'alpha', 'Alpha group', Alpha],
    [element.children[1], 'beta', 'Beta group', Beta],
  ]
  for (const [section, id, title, component] of groups) {
    assert.equal(section.type, 'section')
    assert.equal(section.props.key, id)
    assert.equal(section.props.className, 'mv-tool-group mv-ext-tool-group')
    const [heading, body] = section.children
    assert.equal(heading.type, 'h3')
    assert.equal(heading.props.className, 'mv-group-title')
    assert.equal(heading.children[0], title)
    assert.equal(body.type, 'div')
    assert.equal(body.props.className, 'mv-tool-group-body')
    const mounted = body.children[0]
    assert.equal(mounted.type, component)
    for (const key of FIXED_PROPS) assert.equal(mounted.props[key], PROPS[key], `下游组件应收到 ${key}`)
    assert.deepEqual(Object.keys(mounted.props).sort(), FIXED_PROPS)
  }

  // A section without a title must not render `undefined`.
  const untitled = renderToolsSections([{ id: 'plain', component: Alpha }], PROPS)
  assert.equal(untitled.children[0].children[0].children[0], '')
})

test('CanvasOverlayHost / ToolsExtensionHost：零注册返回 null，不残留独占画布的空层', () => {
  const t = (key) => key
  // react-stub's useSyncExternalStore returns undefined, so the registry hooks
  // deliver the frozen empty snapshot: the collapse-to-null path is exercised.
  assert.equal(CanvasOverlayHost({ surfaceId: 'surface-1', sessionId: null, docked: false, t }), null)
  assert.equal(ToolsExtensionHost({ surfaceId: 'surface-1', sessionId: null, docked: false, t }), null)
  assert.equal(CanvasOverlayHost({}), null)
  assert.equal(ToolsExtensionHost({}), null)
})

test('extension-slots.js：纯展示、≤70 行，宿主按固定契约读取注册表 Hook', () => {
  const slots = readRepoFile('src/client/ui/extension-slots.js')
  const lines = slots.split('\n').length
  assert.ok(lines <= 70, `extension-slots.js 超出 70 行预算：${lines}`)
  assert.doesNotMatch(slots, /\bctx\b/, '展示层不得接触 Cordis 上下文对象')
  for (const word of ['facade', 'FACTS', 'OSGB']) assert.ok(!slots.includes(word), `展示层不得含业务词汇 ${word}`)
  assert.match(slots, /renderOverlayRows\(useRegisteredOverlays\(\), \{ surfaceId, sessionId, docked, t \}\)/)
  assert.match(slots, /renderToolsSections\(useRegisteredToolsSections\(\), \{ surfaceId, sessionId, docked, t \}\)/)
  assert.match(slots, /return h\(\s*React\.Fragment,/, '工具分组父级必须是 Fragment')
})

test('接线：工具卡尾部追加扩展宿主，右栈把三属性透传给工具卡', () => {
  const tools = readRepoFile('src/client/ui/tools-panel.js')
  assert.match(tools, /import \{ ToolsExtensionHost \} from '\.\/extension-slots\.js'/)
  assert.match(tools, /h\(ToolsExtensionHost, \{ key: 'extension', surfaceId, sessionId, docked, t \}\)/)
  assert.match(tools, /surfaceId = null,\s*sessionId = null,\s*docked = false,/)
  assert.ok(tools.indexOf('toolGroups()') < tools.indexOf('h(ToolsExtensionHost,'), '扩展宿主必须在工具分组之后')
  // Same forbidden vocabulary as test/v16-layers-tools-split.test.mjs:77 — the
  // tools card must never grow data-layer controls.
  for (const forbidden of ['Layers3D', 'LayersMap', 'LayerRow', 'onOverlayAdd', 'onSelectTerrain', 'onToggleLayer']) {
    assert.doesNotMatch(tools, new RegExp(forbidden), `工具卡不应包含数据图层 ${forbidden}`)
  }

  const stack = readRepoFile('src/client/ui/right-stack.js')
  assert.match(stack, /surfaceId = null,/)
  assert.match(stack, /sessionId = null,/)
  assert.match(stack, /docked = false,/)
  assert.match(
    stack,
    /h\(ToolsPanel,\s*\{\s*key:\s*'tools',\s*t,\s*surfaceId,\s*sessionId,\s*docked,\s*\.\.\.\(toolsPanel \?\? \{\}\),/,
    '右栈必须把三属性传给工具卡，且显式属性在 spread 之前',
  )
})
