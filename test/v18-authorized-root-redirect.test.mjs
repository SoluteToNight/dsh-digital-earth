/**
 * B1 / v1.8：授权目录在授权之后被替换为 junction/symlink 的越界回归。
 *
 * 三条真实读路径全部覆盖：
 *   - `inspectAllowedLocalPath` / `inspectLocalPath`：替换后的 junction 下的
 *     文件不得被读取（inspect 不经 token，是模型可直接触达的读路径）；
 *   - `tilesHandler`：由 v152-security 覆盖，这里只验证 inspect 与 restore；
 *   - `createRecentDirectories().restore()`：重启时不再把当前物理目标固化进
 *     白名单，缺少 realPath 的旧条目也不再自动恢复（要求重新授权）。
 *
 * 另有一条对照：用户显式打开的 junction（指纹匹配）在 `/scan` 与重启恢复后
 * 都照常放行，证明修复没有误伤合法场景。
 *
 * DSH_HOME 必须在 import 前重定向：constants.js 在模块加载时固化
 * DIRECTORY 状态路径，restore 测试不能写进真实用户目录。
 */
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'

const previousHome = process.env.DSH_HOME
const home = await mkdtemp(join(tmpdir(), 'dsh-de-root-redirect-'))
process.env.DSH_HOME = home

const { scanHandler } = await import(new URL('../src/host/routes.js', import.meta.url).href)
const { inspectAllowedLocalPath, inspectLocalPath } = await import(new URL('../src/host/inspect/fetch.js', import.meta.url).href)
const { createRecentDirectories } = await import(new URL('../src/host/directories.js', import.meta.url).href)
const { isAllowedDirectoryRoot, isLocalResolutionAllowed, resolveLocalTileset } = await import(
  new URL('../src/host/local-resolve.js', import.meta.url).href
)
const { isWithinDirectory } = await import(new URL('../src/host/paths.js', import.meta.url).href)
const { TOKEN } = await import(new URL('../src/host/constants.js', import.meta.url).href)

after(async () => {
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  await rm(home, { recursive: true, force: true })
})

/** Minimal response double: collects status/body like the v152 security suite. */
function fakeResponse() {
  const res = new EventEmitter()
  const chunks = []
  res.statusCode = null
  res.headers = null
  res.writeHead = (status, headers) => {
    res.statusCode = status
    res.headers = headers
    return res
  }
  res.write = (chunk) => {
    chunks.push(Buffer.from(chunk))
    return true
  }
  res.end = (chunk) => {
    if (chunk !== undefined) chunks.push(Buffer.from(chunk))
    return res
  }
  res.text = () => chunks.map((chunk) => chunk.toString('utf8')).join('')
  return res
}

function fakeRequest(url, headers = {}) {
  return { url, headers, method: 'GET' }
}

/** Run the real `/scan` gesture so the allowlist carries a fingerprint. */
async function scanDirectory(directory, allowedDirs) {
  const res = fakeResponse()
  const url = `/api/3dviewer/scan?token=${encodeURIComponent(TOKEN)}&dir=${encodeURIComponent(directory)}`
  await scanHandler(fakeRequest(url, { 'x-dsh-panel': '1' }), res, allowedDirs)
  return res
}

/** Create a junction, or skip the test where the host forbids it. */
async function makeJunction(t, target, linkPath) {
  try {
    await symlink(target, linkPath, 'junction')
    return true
  } catch (error) {
    t.skip(`junction creation is not available here: ${error?.code ?? error}`)
    return false
  }
}

test('inspect 在授权目录被替换为 junction 后拒绝读取目标文件', { skip: process.platform !== 'win32' }, async (t) => {
  const root = join(home, 'inspect-redirect')
  const dataDir = join(root, 'data')
  const outside = join(root, 'outside')
  await mkdir(join(dataDir, 'sub'), { recursive: true })
  await mkdir(outside, { recursive: true })
  await writeFile(join(dataDir, 'sub', 'tileset.json'), '{"asset":{"version":"1.0"}}')
  await writeFile(join(outside, 'DE-INSPECT-SECRET.json'), '{"s":"DE-INSPECT-SECRET"}')

  const allowedDirs = new Set()
  const scanned = await scanDirectory(dataDir, allowedDirs)
  assert.equal(scanned.statusCode, 200, scanned.text())
  assert.ok(
    await inspectAllowedLocalPath(join(dataDir, 'sub', 'tileset.json'), allowedDirs),
    'the authorized file stays readable before the replacement',
  )

  await rm(dataDir, { recursive: true, force: true })
  if (!(await makeJunction(t, outside, dataDir))) return

  assert.equal(
    await inspectAllowedLocalPath(join(dataDir, 'DE-INSPECT-SECRET.json'), allowedDirs),
    null,
    'a file reached through the replacement junction must not pass the allowlist',
  )
  // A pre-fix in-memory allowlist (plain spelling, no fingerprint) must not
  // follow the replacement either.
  assert.equal(
    await inspectAllowedLocalPath(join(dataDir, 'DE-INSPECT-SECRET.json'), new Set([dataDir])),
    null,
    'an unfingerprinted allowlist entry must not follow the replacement',
  )
  await assert.rejects(
    inspectLocalPath(join(dataDir, 'DE-INSPECT-SECRET.json'), allowedDirs),
    (error) => {
      assert.equal(error.code, 'forbidden')
      assert.match(error.message, /outside the folders the user opened/)
      return true
    },
  )
})

test('restore 不把被替换目录的新物理目标固化进白名单', { skip: process.platform !== 'win32' }, async (t) => {
  const root = join(home, 'restore-redirect')
  const normal = join(root, 'normal')
  const legacy = join(root, 'legacy')
  const moved = join(root, 'moved')
  const outside = join(root, 'outside')
  await mkdir(normal, { recursive: true })
  await mkdir(legacy, { recursive: true })
  await mkdir(join(outside, 'nested'), { recursive: true })
  await writeFile(join(outside, 'nested', 'tileset.json'), '{"asset":{"version":"1.0"}}')
  // `moved` was a real folder when the user authorized it, then removed and
  // repointed at `outside` before the restart.
  await mkdir(moved, { recursive: true })
  const movedBefore = await realpath(moved)
  await rm(moved, { recursive: true, force: true })
  if (!(await makeJunction(t, outside, moved))) return

  const stateDir = join(home, 'digital-earth')
  await mkdir(stateDir, { recursive: true })
  await writeFile(
    join(stateDir, 'directories.json'),
    JSON.stringify([
      { path: normal, realPath: await realpath(normal), at: '2026-01-01T00:00:00.000Z' },
      // Older build: no fingerprint at all, so it cannot be trusted on restart.
      { path: legacy, at: '2026-01-02T00:00:00.000Z' },
      { path: moved, realPath: movedBefore, at: '2026-01-03T00:00:00.000Z' },
    ]),
  )

  const allowedDirs = new Set()
  const directories = createRecentDirectories(allowedDirs)
  await directories.restore()

  assert.equal(
    isLocalResolutionAllowed({ path: join(await realpath(normal), 'tileset.json') }, allowedDirs),
    true,
    'a fingerprinted folder that did not move still restores',
  )
  assert.equal(
    isLocalResolutionAllowed({ path: join(await realpath(legacy), 'tileset.json') }, allowedDirs),
    false,
    'an entry without realPath must require a fresh authorization',
  )
  assert.equal(
    isLocalResolutionAllowed({ path: join(outside, 'nested', 'tileset.json') }, allowedDirs),
    false,
    'the replacement target must not be re-allowed',
  )
  assert.ok(
    ![...allowedDirs].some((entry) => isWithinDirectory(entry, outside)),
    'no spelling under the replacement target may enter the allowlist',
  )
  await assert.rejects(
    resolveLocalTileset(join(moved, 'nested', 'tileset.json'), allowedDirs),
    (error) => {
      assert.equal(error.code, 'access_denied')
      return true
    },
    'load must stay denied after the restart',
  )
  // The skipped rows stay listed so the user can click them to re-authorize.
  const listed = directories.list().map((entry) => entry.path)
  assert.ok(listed.includes(legacy), 'a legacy row stays visible for re-authorization')
  assert.ok(listed.includes(moved), 'a redirected row stays visible for re-authorization')
})

test('用户显式打开的 junction 在指纹匹配时仍然放行（scan 与重启恢复）', { skip: process.platform !== 'win32' }, async (t) => {
  const root = join(home, 'junction-ok')
  const store = join(root, 'store')
  const link = join(root, 'link')
  await mkdir(store, { recursive: true })
  await writeFile(join(store, 'tileset.json'), '{"asset":{"version":"1.0"}}')
  if (!(await makeJunction(t, store, link))) return

  const allowedDirs = new Set()
  const scanned = await scanDirectory(link, allowedDirs)
  assert.equal(scanned.statusCode, 200, scanned.text())
  const realLink = await realpath(link)
  assert.ok(isAllowedDirectoryRoot(allowedDirs, link, realLink), 'the authorized junction spelling stays valid')
  const resolution = await resolveLocalTileset(join(link, 'tileset.json'), allowedDirs)
  assert.equal(isLocalResolutionAllowed(resolution, allowedDirs), true, 'a fingerprinted junction still loads')
  assert.ok(await inspectAllowedLocalPath(join(link, 'tileset.json'), allowedDirs), 'a fingerprinted junction still inspects')

  // Restart: the remembered junction restores only because its fingerprint matches.
  const stateDir = join(home, 'digital-earth')
  await mkdir(stateDir, { recursive: true })
  await writeFile(
    join(stateDir, 'directories.json'),
    JSON.stringify([{ path: link, realPath: realLink, at: '2026-01-01T00:00:00.000Z' }]),
  )
  const restored = new Set()
  await createRecentDirectories(restored).restore()
  assert.ok(isAllowedDirectoryRoot(restored, link, await realpath(link)), 'a fingerprinted explicit junction restores')
  assert.equal(
    isLocalResolutionAllowed({ path: join(await realpath(store), 'tileset.json') }, restored),
    true,
    'files under the explicitly authorized junction target stay reachable',
  )
})
