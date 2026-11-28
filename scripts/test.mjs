#!/usr/bin/env node
/**
 * scripts/test.mjs — empty-suite guard for the test gates.
 *
 * Bare `node --test` exits 0 and prints `tests 0` when discovery matches no
 * files at all (test/ renamed or moved). The prepublishOnly / publish gates
 * would then read "no tests ran" as "everything passed".
 *
 * Two modes:
 *   - `--guard`: only verify that discovery found at least one test file, then
 *     exit. Wired as npm's pretest / precheck hook and as the CI / publish
 *     preflight so the canonical `node --test` command stays verbatim in
 *     package.json and the workflows (structural tests assert on that string).
 *   - default: guard, then run `node --test` over the explicitly collected
 *     files and forward its exit code unchanged (for direct local use).
 *
 * `DSH_TEST_DIR` overrides the discovery root. It exists so the empty-suite
 * guard itself can be exercised against a temporary directory; it does not
 * change how `node --test` runs the discovered files.
 *
 * Usage: node scripts/test.mjs [--guard]
 */
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TEST_DIR = process.env.DSH_TEST_DIR ? resolve(process.env.DSH_TEST_DIR) : join(ROOT, 'test')
const TEST_FILE = /\.test\.(?:js|mjs|cjs)$/
const GUARD_ONLY = process.argv.includes('--guard')

/** Recursively collect test files; a missing directory simply yields none. */
function collect(dir) {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...collect(path))
    else if (entry.isFile() && TEST_FILE.test(entry.name)) files.push(path)
  }
  return files
}

const files = collect(TEST_DIR).sort()

if (files.length === 0) {
  console.error(`test: ${TEST_DIR} 下找到 0 个测试文件，拒绝以空套件通过`)
  process.exit(1)
}

if (GUARD_ONLY) {
  console.log(`test: ${TEST_DIR} 下发现 ${files.length} 个测试文件（空套件守卫通过）`)
  process.exit(0)
}

const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
if (result.error) {
  console.error(`test: 无法启动 node --test：${result.error.message}`)
  process.exit(1)
}
process.exit(result.status ?? 1)
