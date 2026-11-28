/**
 * Host-side Cordis service `digitalEarth`: the public extension seam other
 * plugins use to drive an attached panel through the existing command bridge.
 *
 * The service stays deliberately thin. It only validates the caller's action,
 * supplies the bridge's mandatory deadline, and forwards the call untouched, so
 * bridge failures ([access_denied], [access_timeout], ...) keep their codes and
 * messages verbatim. Remote access, path allowlisting and the one-time access
 * dialog therefore stay in exactly one place (bridge.run).
 */
import { LOAD_TIMEOUT_MS, SCENE_TIMEOUT_MS } from './constants.js'

/** Actions an extension may proxy; everything else (e.g. `authorize`) is private. */
export const ALLOWED_ACTIONS = new Set([
  'status', 'list', 'load', 'remove', 'visible',
  'fly', 'reset', 'pick', 'inspect', 'draw', 'get_selection',
])

/** Default deadline of a selection read when the caller passes none. */
const SELECTION_TIMEOUT_MS = 5000

const positiveTimeout = (value, fallback) => (Number.isFinite(value) && value > 0 ? value : fallback)

/**
 * Register the `digitalEarth` Host service for the lifetime of this plugin.
 * Hosts without service provisioning are a no-op so the panel keeps working.
 */
export function mountExtensionService(ctx, { bridge }) {
  if (typeof ctx.provide !== 'function') return

  const isAttached = (sessionId) => typeof sessionId === 'string' && bridge.connectedSessions().includes(sessionId)

  const runCommand = async (sessionId, action, args = {}, opts = {}) => {
    // Gate the action first: an illegal action must report [invalid_action] even
    // when the caller also passed a missing session.
    if (!ALLOWED_ACTIONS.has(action)) {
      throw new Error(`[invalid_action] digital-earth extension service does not proxy action "${action}"`)
    }
    if (typeof sessionId !== 'string' || sessionId.trim() === '') {
      throw new Error('[invalid_session] digital-earth extension service needs a non-empty session id')
    }
    // bridge.js rejects a command without a positive deadline before sending any
    // frame, so the service supplies the same budgets the built-in tools use.
    const timeoutMs = positiveTimeout(opts.timeoutMs, action === 'load' ? LOAD_TIMEOUT_MS : SCENE_TIMEOUT_MS)
    return bridge.run(sessionId, action, args, timeoutMs, opts.signal)
  }

  const getSelection = async (sessionId, opts = {}) => {
    if (!isAttached(sessionId)) return null
    const timeoutMs = positiveTimeout(opts.timeoutMs, SELECTION_TIMEOUT_MS)
    const res = await bridge.run(sessionId, 'get_selection', {}, timeoutMs, opts.signal)
    return res?.selection ?? null
  }

  const api = Object.freeze({ version: '1.0', isAttached, runCommand, getSelection })
  ctx.effect(() => ctx.provide('digitalEarth', api), 'digital-earth: host extension service')
}
