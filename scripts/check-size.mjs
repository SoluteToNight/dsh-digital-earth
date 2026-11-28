#!/usr/bin/env node
/**
 * Architecture guide (soft): keep authored modules small enough to stay reviewable.
 *
 * The v1.x tree was two mega-files (index.js 5k lines, client.js 7.4k lines) and
 * every later change landed in them, which is how the plugin turned into a pile.
 * This script warns (without failing CI) when a file grows past its soft target,
 * guiding agents to extract cohesive helpers/submodules instead of bloating one file.
 *
 * Generated artifacts (client.js) are exempt: they are build output.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

/** Directory -> maximum lines per authored file. */
const BUDGETS = [
  { dir: 'src/host', max: 600 },
  { dir: 'src/client', max: 900 },
]
/** Files that must stay small on their own. */
const FILE_BUDGETS = [
  { file: 'index.js', max: 80 },
  { file: 'scripts/build-client.mjs', max: 200 },
]
/**
 * Time-boxed exceptions for a file that is mid-decomposition. The max is the
 * CURRENT size rounded up: the file may not grow, and the entry must be removed
 * (or lowered) when the milestone that shrinks it lands. An exception is printed
 * as a warning so it cannot be forgotten.
 */
const EXCEPTIONS = new Map([
  // M3 phase 2 (scene runtime extraction) is in progress: the analysis engine and
  // other scene modules are being moved out. The number is lowered every time a
  // slice lands, so the file can only shrink.
  // v1.5.2 raised it by 46 lines for the hidden-tab capture / authorisation hooks
  // and the per-command watchdog (the layer-kind and reveal-panel helpers were
  // already extracted to keep most of the growth out).
  // S1-T5 extracted the recent-directories menu to ui/recent-dirs-menu.js, which
  // brought the file down to ~2860 lines (target 2880); 2900 keeps a small margin.
  ['src/client/viewer/ViewerSurface.js', 2900],
])

async function walk(dir) {
  const found = []
  let entries
  try {
    entries = await readdir(join(ROOT, dir), { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...(await walk(path)))
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) found.push(path)
  }
  return found
}

/**
 * Repo-relative path with forward slashes. `path.join` yields backslashes on
 * Windows, so a budget keyed `src/client/...` would silently stop matching there
 * (the CI matrix runs both platforms — the guard must behave identically).
 */
const normalise = (path) => path.split(sep).join('/')

const warnings = []
const rows = []

for (const { dir, max } of BUDGETS) {
  for (const rawPath of await walk(dir)) {
    const path = normalise(rawPath)
    const lines = (await readFile(join(ROOT, path), 'utf8')).split('\n').length
    const exception = EXCEPTIONS.get(path)
    const budget = exception ?? max
    const over = lines > budget
    rows.push({ path, lines, max: budget, over, exception: exception !== undefined })
    if (over) warnings.push(`${path}: ${lines}/${budget} lines (soft target exceeded — split cohesive helpers/submodules into dedicated files)`)
    else if (exception !== undefined) warnings.push(`${path}: ${lines}/${budget} lines (time-boxed exception — continue splitting when touching this file)`)
  }
}

for (const { file, max } of FILE_BUDGETS) {
  const fileStat = await stat(join(ROOT, file)).catch(() => null)
  if (!fileStat?.isFile()) continue
  const lines = (await readFile(join(ROOT, file), 'utf8')).split('\n').length
  const over = lines > max
  rows.push({ path: file, lines, max, over })
  if (over) warnings.push(`${file}: ${lines}/${max} lines (soft target exceeded — keep entry thin by delegating into src/)`)
}

rows.sort((a, b) => b.lines - a.lines)
for (const { path, lines, max, over, exception } of rows) {
  const flag = over ? 'WARN' : exception ? 'INFO' : ' ok '
  console.log(`${flag} ${String(lines).padStart(5)} / ${String(max).padStart(5)}  ${relative(ROOT, join(ROOT, path))}`)
}

for (const warning of warnings) console.warn(`size guide: ${warning}`)
console.log(
  warnings.length > 0
    ? `\nsize guide (soft): ${warnings.length} advisory notice(s) — please split large files by responsibility; continuing without blocking.`
    : '\nsize guide: every authored file is inside its soft target',
)
