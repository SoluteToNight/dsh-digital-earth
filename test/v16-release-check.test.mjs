/**
 * v1.6 release readiness — `npm run release:check`.
 *
 * The publish workflow is tag-only (tag must equal v<package.json version> on
 * main). Before a tag exists, `scripts/release-check.mjs` verifies everything that
 * can be checked locally and MUST stay read-only: no publish, no tag, no push.
 * These assertions pin the script contract and the version single-source rules.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { readRepoFile } from './helpers/source.mjs'

const script = readRepoFile('scripts/release-check.mjs')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('release:check：npm script 已接线，且脚本是只读 dry-run', () => {
  assert.equal(pkg.scripts['release:check'], 'node scripts/release-check.mjs')
  // 绝不能自动发布会造成副作用的命令。
  assert.doesNotMatch(script, /npm publish|git tag|git push|npm version/i)
  assert.match(script, /Dry-run only: nothing was tagged, committed, pushed or published\./)
  assert.match(script, /Release target: v\$\{version\}/)
})

test('release:check：校验版本单源（package/README 徽章/About/CHANGELOG 顶部）', () => {
  assert.match(script, /CHANGELOG top heading is ## \$\{version\}/)
  assert.match(script, /README\.md badge shows \$\{version\}/)
  assert.match(script, /README\.en\.md badge shows \$\{version\}/)
  assert.match(script, /Host About version is \$\{version\}/)
  assert.match(script, /Client About version is \$\{version\}/)
  assert.match(script, /cveo-dsh-digital-earth-\$\{version\}\.tgz/)
})

test('release:check：跑产物可复现、尺寸指引（advisory）与 npm pack dry-run', () => {
  assert.match(script, /scripts\/build-client\.mjs', '--check'/)
  assert.match(script, /scripts\/check-size\.mjs/)
  assert.match(script, /npm pack --dry-run --json/)
  for (const required of ['index.js', 'client.js', 'src/host', 'src/client', 'vendor/cesium', 'CHANGELOG.md']) {
    assert.ok(script.includes(`'${required}'`), `pack 校验缺少 ${required}`)
  }
  // Windows 下 npm 是 npm.cmd，必须走 shell；否则 ENOENT。
  assert.match(script, /process\.platform === 'win32'/)
})

test('release:check：尺寸指引如实声明为 soft/advisory/non-blocking，不谎称文件都在预算内', () => {
  // scripts/check-size.mjs 只 console.warn，从不因超出软目标设置非零退出码
  // （AGENTS.md 明确它是软约束）。release:check 不能把「软指引跑过」写成
  // 「所有文件都在预算内」的合规声明——那种输出对超限永远为绿，属于假门禁。
  assert.doesNotMatch(script, /inside the size budget/)
  assert.match(script, /ok {3}size guide ran \(soft, advisory, non-blocking\)/)
  // 注释里必须交代「超限只告警、不阻塞」，避免后来者再把它改回阻塞门禁。
  assert.match(script, /soft split guide/i)
  assert.match(script, /only warns/i)
  assert.match(script, /never exits non-zero for overage/i)
  assert.match(script, /advisory check/)
})

test('release:check：版本单一来源，tag 目标即 package.json 版本', () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  const changelog = readRepoFile('CHANGELOG.md')
  assert.ok(changelog.startsWith(`# Changelog\n\n## ${pkg.version}\n`))
  assert.ok(readRepoFile('README.md').includes(`版本-${pkg.version}-`))
  assert.ok(readRepoFile('README.en.md').includes(`version-${pkg.version}-`))
  assert.ok(readRepoFile('src/host/about.js').includes(`version: '${pkg.version}'`))
  assert.ok(readRepoFile('src/client/messages.js').includes(`version: '${pkg.version}'`))
  assert.ok(readRepoFile('README.md').includes(`cveo-dsh-digital-earth-${pkg.version}.tgz`))
})
