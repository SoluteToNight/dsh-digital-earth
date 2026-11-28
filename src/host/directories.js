/**
 * Remembered-folder merge/read/persist plus the page-only directory route.
 *
 * v1.5 host split: implementation moved verbatim from the index.js monolith.
 */
import { promises as fs } from 'node:fs'
import { basename, resolve } from 'node:path'
import { DIRECTORIES_FILE, MAX_RECENT_DIRECTORIES } from './constants.js'
import { isSafeOpenedDirectory, realPathOr } from './paths.js'
import { authorizeAllowedDirectory, samePath } from './local-resolve.js'
import { sendJson } from './http.js'
import { writeJsonAtomic } from './fs-util.js'

// ---------------------------------------------------------------------------
// Remembered folders (directories.json). `/scan` remains the only way a folder
// enters the allowlist, but that gesture is a user decision: remembering it lets
// the agent load the same data after a DSH restart without asking again. The
// list is page-only data for the panel's data menu; it never reaches tool
// results, so absolute local paths stay between the host and this page.
// ---------------------------------------------------------------------------

/**
 * Test seam: pure merge for the remembered-folder list. The new entry becomes
 * the newest item, a duplicate path keeps only its newest position, and the
 * result is capped at `max`. Neither argument is mutated. `realPath` (the
 * folder's real path at authorization time) is carried through when present;
 * entries written by older builds simply lack it.
 */
export function mergeRecentDirectories(list, entry, max = MAX_RECENT_DIRECTORIES) {
  const entries = []
  if (entry !== null && typeof entry === 'object' && typeof entry.path === 'string' && entry.path.trim() !== '') {
    const at = typeof entry.at === 'string' && entry.at !== '' ? entry.at : new Date().toISOString()
    const fresh = { path: entry.path.trim(), at }
    if (typeof entry.realPath === 'string' && entry.realPath.trim() !== '') fresh.realPath = entry.realPath.trim()
    entries.push(fresh)
  }
  if (Array.isArray(list)) entries.push(...list)
  return sanitizeRecentDirectories(entries, max)
}

/** Deduplicate by path, keep arrival order (newest first), cap the length. */
function sanitizeRecentDirectories(entries, max = MAX_RECENT_DIRECTORIES) {
  const limit = Number.isInteger(max) && max > 0 ? max : MAX_RECENT_DIRECTORIES
  const seen = new Set()
  const clean = []
  for (const item of entries) {
    if (item === null || typeof item !== 'object') continue
    if (typeof item.path !== 'string' || item.path.trim() === '') continue
    const path = item.path.trim()
    if (seen.has(path)) continue
    seen.add(path)
    const entry = { path, at: typeof item.at === 'string' ? item.at : '' }
    // Older directories.json entries have no realPath: keep reading them (the
    // page still lists them), but restore() will not trust them.
    if (typeof item.realPath === 'string' && item.realPath.trim() !== '') entry.realPath = item.realPath.trim()
    clean.push(entry)
    if (clean.length >= limit) break
  }
  return clean
}

async function readRecentDirectories() {
  let text
  try {
    text = await fs.readFile(DIRECTORIES_FILE, 'utf8')
  } catch {
    return []
  }
  try {
    const parsed = JSON.parse(text)
    const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.directories) ? parsed.directories : []
    return sanitizeRecentDirectories(entries)
  } catch {
    return []
  }
}

const ACCESS_CHECK_TIMEOUT_MS = 300

async function pathAccessible(target) {
  let timer = null
  try {
    return await Promise.race([
      fs.access(target).then(() => true, () => false),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), ACCESS_CHECK_TIMEOUT_MS)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/**
 * GET: folders remembered from earlier sessions. This response is data for the
 * page only — it is never merged into a tool result, so the token-bearing route
 * cannot hand absolute local paths to the model.
 */
export async function directoriesHandler(getDirectories, req, res) {
  const entries = typeof getDirectories === 'function' ? getDirectories() : []
  const slice = (Array.isArray(entries) ? entries : []).slice(0, MAX_RECENT_DIRECTORIES)
  const directories = await Promise.all(
    slice.map(async (entry) => ({
      path: entry.path,
      name: basename(entry.path),
      at: entry.at,
      exists: await pathAccessible(entry.path),
    })),
  )
  sendJson(res, 200, { directories })
}

/**
 * Page-only remembered-folder state for one plugin instance. `/scan` remains the
 * only way a folder enters the allowlist; remembering it lets the agent load the
 * same data after a DSH restart without asking again.
 */
export function createRecentDirectories(allowedDirs) {
  let recentDirectories = []
  // Writes are serialised like the source catalog: two quick scans must never
  // let an older snapshot land after a newer one. The snapshot is captured at
  // call time so the queued write persists exactly the list that gesture saw.
  let persistChain = Promise.resolve()

  const rememberDirectory = (directory, realPath) => {
    const entry = { path: directory, at: new Date().toISOString() }
    // The fingerprint survives the restart with the entry; without it a later
    // restore cannot prove the folder still points where the user opened it.
    if (typeof realPath === 'string' && realPath !== '') entry.realPath = realPath
    recentDirectories = mergeRecentDirectories(recentDirectories, entry)
    const snapshot = recentDirectories
    persistChain = persistChain.then(() => persistRecentDirectories(snapshot)).catch(() => {})
  }

  const rememberScannedDirectory = (resolvedDir, realDir) => {
    // Record the resolved spelling last, so the page lists the path the user
    // actually picked first; a junctioned folder contributes both spellings,
    // each tagged with the real path it resolved to during this gesture.
    if (realDir !== resolvedDir) rememberDirectory(realDir, realDir)
    rememberDirectory(resolvedDir, realDir)
  }

  /**
   * Restore remembered folders into the allowlist. A missing or unreadable
   * folder (unmounted drive, deleted directory) is skipped, and one bad entry
   * must never fail plugin startup; everything here swallows its errors.
   *
   * Restore has no fresh user gesture behind it, so an entry is re-allowed only
   * when it still resolves to the real path recorded at authorization time. A
   * folder that was deleted and replaced by a junction/symlink (or an entry
   * written by an older build without a fingerprint) is left out of the
   * allowlist: the user has to open it again in the panel.
   */
  const restore = async () => {
    const entries = await readRecentDirectories()
    const restored = []
    for (const entry of entries) {
      try {
        const directory = resolve(entry.path)
        // A drive/share root would hand the agent every file on it.
        if (!isSafeOpenedDirectory(directory)) continue
        // Keep the row in the page's recent list even when it cannot be
        // re-allowed, so the user can click it and authorize it again.
        restored.push(entry)
        // No fingerprint (older build) -> require a fresh /scan gesture.
        if (typeof entry.realPath !== 'string' || entry.realPath === '') continue
        // A fingerprint that is itself a root/UNC/non-absolute value is not usable.
        if (!isSafeOpenedDirectory(entry.realPath)) continue
        try {
          await fs.access(directory)
        } catch {
          continue
        }
        const realDirectory = await realPathOr(directory)
        if (!isSafeOpenedDirectory(realDirectory)) continue
        // Replaced after authorization: never add the new physical target.
        if (!samePath(realDirectory, entry.realPath)) continue
        authorizeAllowedDirectory(allowedDirs, directory, realDirectory)
        if (!samePath(directory, realDirectory)) authorizeAllowedDirectory(allowedDirs, realDirectory, realDirectory)
      } catch {
        // Best effort: keep loading the remaining entries.
      }
    }
    recentDirectories = sanitizeRecentDirectories([...recentDirectories, ...restored])
  }

  return { rememberScannedDirectory, restore, list: () => recentDirectories }
}

/** Replace the remembered list atomically, with the catalog's temp+rename rule. */
async function writeRecentDirectories(list) {
  await writeJsonAtomic(DIRECTORIES_FILE, list)
}

/** Best effort: a read-only DSH home must never fail a panel request. */
function persistRecentDirectories(list) {
  return writeRecentDirectories(list).catch(() => {})
}
