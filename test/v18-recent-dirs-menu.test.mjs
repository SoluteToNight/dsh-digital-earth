/**
 * v1.8 recent-directories menu: the Data menu's Host-remembered folders were
 * extracted from viewer/ViewerSurface.js into ui/recent-dirs-menu.js (S1-T5).
 *
 * The structural assertions lock the DEFINITIONS moving out — not the bare
 * identifiers, which ViewerSurface still calls — so the extraction can only be
 * undone by re-adding the old functions, never by renaming a call site.
 */
import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { readRepoFile } from './helpers/source.mjs'

// recent-dirs-menu.js pulls preferences.js/format.js -> i18n.js, which imports
// React (the DSH host provides it at runtime; the repo has no React dependency).
register('./helpers/react-stub-loader.mjs', import.meta.url)
const { normalizeRecentDirectories, loadRecentDirectories, scanRecentDirectory, RecentDirsMenuItems, useRecentDirectories } =
  await import('../src/client/ui/recent-dirs-menu.js')

/** Minimal translator: keys stay readable, params are appended as JSON. */
const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key)

/** fetch stand-in that records every call and returns one canned response. */
function fakeFetch(response, calls) {
  return async (url, options) => {
    calls.push({ url, options })
    return response
  }
}

test('normalizeRecentDirectories：接受字符串与 { path, name }，跳过空目录', () => {
  const entries = normalizeRecentDirectories({
    directories: [
      'C:\\data\\alpha',
      'D:/beta/',
      { path: 'C:\\data\\gamma', name: 'Gamma 目录' },
      { path: 'C:\\data\\delta' },
    ],
  })
  assert.deepEqual(entries, [
    { dir: 'C:\\data\\alpha', name: 'alpha' },
    { dir: 'D:/beta/', name: 'beta' },
    { dir: 'C:\\data\\gamma', name: 'Gamma 目录' },
    { dir: 'C:\\data\\delta', name: 'delta' },
  ])

  // Empty strings, non-string paths, nameless objects and junk are all dropped.
  assert.deepEqual(
    normalizeRecentDirectories({ directories: ['', null, 42, {}, { path: '' }, { path: 7 }, 'E:\\only'] }),
    [{ dir: 'E:\\only', name: 'only' }],
  )
  // Missing / malformed payloads never throw.
  assert.deepEqual(normalizeRecentDirectories(undefined), [])
  assert.deepEqual(normalizeRecentDirectories({}), [])
  assert.deepEqual(normalizeRecentDirectories({ directories: 'nope' }), [])
})

test('normalizeRecentDirectories：默认最多 5 条，limit 可下调', () => {
  const many = Array.from({ length: 7 }, (_, index) => `C:\\data\\d${index + 1}`)
  const capped = normalizeRecentDirectories({ directories: many })
  assert.equal(capped.length, 5)
  assert.equal(capped.at(-1).dir, 'C:\\data\\d5')
  assert.deepEqual(normalizeRecentDirectories({ directories: many }, 2).map((entry) => entry.dir), [
    'C:\\data\\d1',
    'C:\\data\\d2',
  ])
})

test('loadRecentDirectories：缺 directoriesUrl 返回空数组且不发请求', async () => {
  const calls = []
  const fetchFn = fakeFetch({ ok: true, json: async () => ({ directories: [] }) }, calls)
  assert.deepEqual(await loadRecentDirectories(undefined, fetchFn), [])
  assert.deepEqual(await loadRecentDirectories({}, fetchFn), [])
  assert.deepEqual(await loadRecentDirectories({ directoriesUrl: '' }, fetchFn), [])
  assert.deepEqual(await loadRecentDirectories({ directoriesUrl: 42 }, fetchFn), [])
  assert.equal(calls.length, 0)
})

test('loadRecentDirectories：同源请求，非 2xx 抛错，正常响应交给 normalize', async () => {
  const calls = []
  const payload = { directories: ['C:\\data\\alpha', { path: 'D:\\beta', name: 'Beta' }] }
  const entries = await loadRecentDirectories({ directoriesUrl: '/api/dirs' }, fakeFetch({ ok: true, json: async () => payload }, calls))
  assert.deepEqual(entries, [
    { dir: 'C:\\data\\alpha', name: 'alpha' },
    { dir: 'D:\\beta', name: 'Beta' },
  ])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/dirs')
  assert.deepEqual(calls[0].options, { credentials: 'same-origin' })

  await assert.rejects(
    loadRecentDirectories({ directoriesUrl: '/api/dirs' }, fakeFetch({ ok: false, status: 500, json: async () => ({}) }, [])),
    /HTTP 500/,
  )
})

test('scanRecentDirectory：URL 编码 token/dir，并带上面板标记头', async () => {
  const calls = []
  const meta = { scanUrl: '/api/scan', token: 'to ken' }
  const data = await scanRecentDirectory(meta, 'C:\\data\\my folder&x=1', fakeFetch({ ok: true, json: async () => ({ items: [{ name: 'tile' }] }) }, calls))
  assert.deepEqual(data, { items: [{ name: 'tile' }] })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/scan?token=to%20ken&dir=C%3A%5Cdata%5Cmy%20folder%26x%3D1')
  assert.deepEqual(calls[0].options, { credentials: 'same-origin', headers: { 'x-dsh-panel': '1' } })

  await assert.rejects(
    scanRecentDirectory(meta, 'C:\\data\\a', fakeFetch({ ok: false, status: 403, json: async () => ({}) }, [])),
    /HTTP 403/,
  )
})

test('RecentDirsMenuItems：空列表返回 null，非空渲染标签与条目', () => {
  assert.equal(RecentDirsMenuItems({ t, entries: [], onOpen: () => {} }), null)
  assert.equal(RecentDirsMenuItems({ t, entries: undefined, onOpen: () => {} }), null)

  const opened = []
  const element = RecentDirsMenuItems({
    t,
    entries: [
      { dir: 'C:\\data\\alpha', name: 'alpha' },
      { dir: 'D:\\beta', name: 'Beta' },
    ],
    onOpen: (dir) => opened.push(dir),
  })
  assert.ok(element)
  assert.equal(element.children.length, 3)
  assert.equal(element.children[0].props.className, 'mv-menu-label')
  assert.equal(element.children[0].children[0], 'menu.recentDirs')
  assert.equal(element.children[1].props.title, 'C:\\data\\alpha')
  assert.equal(element.children[1].children[0].props.className, 'ellipsis')
  assert.equal(element.children[1].children[0].children[0], 'alpha')
  element.children[2].props.onClick()
  assert.deepEqual(opened, ['D:\\beta'])
})

/** Run one hook instance with recording setters (react stub hooks are inert). */
function hookFixture(metaRef) {
  const events = []
  const api = useRecentDirectories({
    openMenu: null,
    directoriesUrl: undefined,
    metaRef,
    t,
    showToast: (text) => events.push(['toast', text]),
    setOpenMenu: (value) => events.push(['openMenu', value]),
    setBusy: (value) => events.push(['busy', value]),
    setScan: (value) => events.push(['scan', value]),
  })
  return { api, events }
}

/** Swap the global fetch for one call and always restore it. */
async function withFetch(fetchFn, run) {
  const original = globalThis.fetch
  globalThis.fetch = fetchFn
  try {
    return await run()
  } finally {
    globalThis.fetch = original
  }
}

test('useRecentDirectories：openRecentDirectory 复用 /scan 并写入 items', async () => {
  const { api, events } = hookFixture({ current: { scanUrl: '/api/scan', token: 'tk' } })
  const calls = []
  await withFetch(fakeFetch({ ok: true, json: async () => ({ items: [{ name: 'tile' }] }) }, calls), () =>
    api.openRecentDirectory('C:\\data\\a'),
  )
  assert.deepEqual(events[0], ['openMenu', null])
  assert.deepEqual(events[1], ['busy', 'toast.busyDirectory'])
  assert.deepEqual(
    events.filter(([kind]) => kind === 'scan'),
    [['scan', { dir: 'C:\\data\\a', items: [{ name: 'tile' }] }]],
  )
  assert.deepEqual(events.at(-1), ['busy', ''])
  assert.equal(calls[0].url, '/api/scan?token=tk&dir=C%3A%5Cdata%5Ca')
})

test('useRecentDirectories：空 items 提示 scanEmpty，失败提示 scanFailed，finally 清 busy', async () => {
  const empty = hookFixture({ current: { scanUrl: '/api/scan', token: 'tk' } })
  await withFetch(fakeFetch({ ok: true, json: async () => ({ items: [] }) }, []), () => empty.api.openRecentDirectory('C:\\empty'))
  assert.deepEqual(empty.events.filter(([kind]) => kind === 'toast'), [['toast', 'toast.scanEmpty']])
  assert.equal(empty.events.some(([kind]) => kind === 'scan'), false)
  assert.deepEqual(empty.events.at(-1), ['busy', ''])

  const failed = hookFixture({ current: { scanUrl: '/api/scan', token: 'tk' } })
  await withFetch(fakeFetch({ ok: false, status: 500, json: async () => ({}) }, []), () => failed.api.openRecentDirectory('C:\\a'))
  const toasts = failed.events.filter(([kind]) => kind === 'toast')
  assert.equal(toasts.length, 1)
  assert.match(toasts[0][1], /^toast\.scanFailed /)
  assert.match(toasts[0][1], /HTTP 500/)
  assert.deepEqual(failed.events.at(-1), ['busy', ''])
})

test('静态：最近目录逻辑已搬出 ViewerSurface，调用点与新模块定义仍在', () => {
  const viewer = readRepoFile('src/client/viewer/ViewerSurface.js')
  const topbar = readRepoFile('src/client/ui/topbar.js')
  const menu = readRepoFile('src/client/ui/recent-dirs-menu.js')
  // Only the DEFINITIONS must be gone: the identifiers stay as calls/params.
  assert.doesNotMatch(viewer, /const refreshRecentDirs\s*=/)
  assert.doesNotMatch(viewer, /async function openRecentDirectory\s*\(/)
  // The call sites must survive via the extracted directory wiring & topbar data menu.
  assert.match(viewer, /refreshRecentDirs\(\)/)
  assert.match(viewer, /onOpenRecentDirectory:\s*openRecentDirectory/)
  assert.match(viewer, /createLocalDirectoryWiring/)
  assert.match(viewer, /h\(TopBar,/)
  assert.match(topbar, /dataMenuItems/)
  // The moved definitions and the Host-contract literals live in the new module.
  assert.match(menu, /async function refreshRecentDirs\s*\(/)
  assert.match(menu, /async function openRecentDirectory\s*\(/)
  assert.match(menu, /metaRef\.current\?\.directoriesUrl/)
  assert.match(menu, /headers: \{ 'x-dsh-panel': '1' \}/)
})

test('静态：ViewerSurface ≤ 2880 行，recent-dirs-menu ≤ 90 行', () => {
  const viewer = readRepoFile('src/client/viewer/ViewerSurface.js')
  const viewerLines = viewer.endsWith('\n') ? viewer.split('\n').length - 1 : viewer.split('\n').length
  assert.ok(viewerLines <= 2880, `ViewerSurface 行数 ${viewerLines} 超过预算 2880`)
  // check-size.mjs counts the trailing newline as a line, so use the same rule.
  const menuLines = readRepoFile('src/client/ui/recent-dirs-menu.js').split('\n').length
  assert.ok(menuLines <= 90, `recent-dirs-menu 行数 ${menuLines} 超过预算 90`)
})
