/**
 * Token-free path helpers: host blocking, filesystem-safe labels and timestamps.
 *
 * v1.5 host split: implementation moved verbatim from the index.js monolith.
 */
import { promises as fs } from 'node:fs'
import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { isAbsolute, parse, resolve, sep } from 'node:path'

export const toB64 = (value) => Buffer.from(value, 'utf8').toString('base64url')
export const fromB64 = (value) => Buffer.from(value, 'base64url').toString('utf8')
export const segments = (value) => value.split('/').filter((part) => part.length > 0)
export const decodeSegment = (value) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/** Hosts the proxy must never reach: loopback, private ranges and link-local. */
export function blockedHost(origin) {
  let hostname
  try {
    hostname = new URL(origin).hostname.toLowerCase().replace(/\.+$/, '')
  } catch {
    return true
  }
  if (hostname.startsWith('[')) return true
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true
  if (hostname.endsWith('.local') || hostname.endsWith('.internal')) return true
  // The URL parser normalises numeric IPv4 spellings, but reject the raw forms
  // too (decimal `2130706433`, hex `0x7f000001`) in case a parser does not.
  const rawHost = origin.replace(/^https?:\/\//i, '').split(/[/?#:]/)[0].toLowerCase().replace(/\.+$/, '')
  if (/^\d+$/.test(rawHost) || /^0x[0-9a-f]+$/.test(rawHost)) return true
  const parts = hostname.split('.').map((part) => Number(part))
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return false
  const [a, b] = parts
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
}

/** Strip IPv6 brackets, a scope id (`fe80::1%eth0`) and surrounding whitespace. */
function bareIp(value) {
  return value.trim().replace(/^\[/, '').replace(/\]$/, '').replace(/%.*$/, '').toLowerCase()
}

/**
 * Reserved, private or loopback IPv4? Everything that follows the strict
 * private list covers ranges that a public tileset host never legitimately uses:
 * 0/8, 100.64/10 CGNAT, 192.0.0/24 + 192.0.2/24, 198.18/15 benchmarking,
 * 198.51.100/24 + 203.0.113/24 documentation and 224/4 multicast or 240/4
 * reserved (including the 255.255.255.255 broadcast).
 */
function isBlockedIpv4(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b, c] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  return a >= 224
}

/** Expand an IPv6 spelling (including an embedded IPv4 tail) to eight groups. */
function expandIpv6(address) {
  let text = address
  if (text.includes('.')) {
    const lastColon = text.lastIndexOf(':')
    if (lastColon === -1) return null
    const v4 = text.slice(lastColon + 1).split('.').map(Number)
    if (v4.length !== 4 || v4.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null
    text = `${text.slice(0, lastColon + 1)}${(((v4[0] << 8) | v4[1]) >>> 0).toString(16)}:${(((v4[2] << 8) | v4[3]) >>> 0).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const left = halves[0] === '' ? [] : halves[0].split(':')
  const right = halves.length === 2 && halves[1] !== '' ? halves[1].split(':') : []
  let groups
  if (halves.length === 1) {
    groups = left
  } else {
    const missing = 8 - left.length - right.length
    if (missing < 1) return null
    groups = [...left, ...Array(missing).fill('0'), ...right]
  }
  if (groups.length !== 8) return null
  const numbers = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN))
  return numbers.some(Number.isNaN) ? null : numbers
}

/**
 * Loopback (`::1`), unspecified (`::`), ULA (fc00::/7), link-local (fe80::/10),
 * multicast (ff00::/8) and IPv4-mapped/compatible/6to4/NAT64 addresses whose
 * embedded IPv4 is itself blocked. An unparseable spelling fails closed.
 */
function isBlockedIpv6(address) {
  const groups = expandIpv6(address)
  if (groups === null) return true
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups
  if (groups.every((group) => group === 0)) return true
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true
  if ((g0 & 0xff00) === 0xff00) return true
  if ((g0 & 0xfe00) === 0xfc00) return true
  if ((g0 & 0xffc0) === 0xfe80) return true
  const embedded = (hi, lo) => `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) return isBlockedIpv4(embedded(g6, g7))
  if (g0 === 0x2002) return isBlockedIpv4(embedded(g1, g2))
  if (g0 === 0x64 && g1 === 0xff9b) return isBlockedIpv4(embedded(g6, g7))
  return false
}

/** One address literal (IPv4 or IPv6); unknown text fails closed. */
function isBlockedAddress(value) {
  const address = bareIp(value)
  const family = isIP(address)
  if (family === 4) return isBlockedIpv4(address)
  if (family === 6) return isBlockedIpv6(address)
  return true
}

/**
 * Resolve-then-check companion to `blockedHost`, used before every outbound
 * request the host makes on the page's behalf.
 *
 * `blockedHost` only matches hostname *spellings*, so a public wildcard DNS name
 * such as `127.0.0.1.nip.io` that resolves to loopback or a private range would
 * otherwise reach the host process and be proxied back to the page. This guard
 * keeps the literal check, then resolves A/AAAA through an injectable `lookup`
 * (default `node:dns/promises` `lookup`) and rejects the host if *any* answer is
 * loopback, private, CGNAT, link-local (including the 169.254.169.254 metadata
 * address), ULA, multicast/reserved, IPv4-mapped, or unknown. A lookup failure
 * fails closed.
 *
 * Residual risk: the host has no fetch dispatcher that can pin the checked
 * address, so the connection `fetch` opens afterwards performs its own DNS
 * lookup. A hostile resolver or a DNS-rebinding TTL flip between the two
 * lookups can still steer that second resolution at a private address. This
 * guard narrows the window; it does not eliminate it.
 */
export async function blockedHostAsync(origin, { lookup = dnsLookup } = {}) {
  if (blockedHost(origin)) return true
  let hostname
  let protocol
  try {
    const url = new URL(origin)
    protocol = url.protocol
    hostname = bareIp(url.hostname.replace(/\.+$/, ''))
  } catch {
    return true
  }
  if (protocol !== 'http:' && protocol !== 'https:') return true
  // A literal address never needs DNS, and is checked with the wider classifier
  // above (which also catches spellings like 100.64.0.1 that the literal-only
  // `blockedHost` does not).
  if (isIP(hostname) !== 0) return isBlockedAddress(hostname)
  let answers
  try {
    answers = await lookup(hostname, { all: true })
  } catch {
    return true
  }
  const list = Array.isArray(answers) ? answers : [answers]
  if (list.length === 0) return true
  for (const answer of list) {
    const address = typeof answer === 'string' ? answer : answer?.address
    if (typeof address !== 'string' || isBlockedAddress(address)) return true
  }
  return false
}

/** `fs.realpath` that falls back to the resolved input when the path is missing. */
export async function realPathOr(value) {
  try {
    return await fs.realpath(value)
  } catch {
    return resolve(value)
  }
}

/** A filesystem root (`C:\`, `C:/`, `/`, a UNC share root): never a data folder. */
export function isFilesystemRoot(value) {
  const resolved = resolve(value)
  return parse(resolved).root === resolved
}

const IS_WINDOWS = process.platform === 'win32'

/** Comparison key: resolved, and case-folded on Windows where paths are case-insensitive. */
const pathKey = (value) => {
  const resolved = resolve(value)
  return IS_WINDOWS ? resolved.toLowerCase() : resolved
}

export function isWithinDirectory(target, root) {
  const targetKey = pathKey(target)
  const rootKey = pathKey(root)
  if (targetKey === rootKey) return true
  return targetKey.startsWith(rootKey.endsWith(sep) ? rootKey : `${rootKey}${sep}`)
}

/** Windows UNC paths (`\\host\share`) and their `//host/share` spelling. */
export function isUncPath(value) {
  const text = typeof value === 'string' ? value : ''
  return text.startsWith('\\\\') || /^\/\/[^/]/.test(text)
}

/**
 * A folder the panel may open or serve: absolute, not a filesystem/share root
 * and not a UNC / extended-length / device path.
 *
 * Junction and symlink targets are checked with this too, so a harmless-looking
 * folder name that resolves to `C:\` (or to a share) never enters the allowlist.
 */
export function isSafeOpenedDirectory(value) {
  if (typeof value !== 'string' || value.trim() === '') return false
  if (!isAbsolute(value)) return false
  const resolved = resolve(value)
  if (isFilesystemRoot(resolved) || isUncPath(resolved)) return false
  // `\\?\C:\` and `\\.\C:` resolve to a drive root / UNC spelling on Windows;
  // reject the raw spelling as well so no parser difference can slip through.
  if (/^\\\\[?.]\\/.test(value) || /^\\\\[?.]\\/.test(resolved)) return false
  return true
}

export function sanitizeLabel(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

export function timeStamp() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}
