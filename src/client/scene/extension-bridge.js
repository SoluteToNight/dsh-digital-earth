/**
 * extension-bridge.js — client half of the Digital Earth extension seam.
 *
 * A `surfaceId` names one mounted ViewerSurface and a `sessionId` groups them;
 * the bridge resolves either form and forwards camera / selection / layer calls.
 * It never imports `plugin.js` (that module imports this one) and reuses
 * `openEarthPanel` instead of duplicating the sidebar/layout fallback.
 *
 * Camera echo: `setCameraPose` moves the camera itself, and Cesium raises ONE
 * deferred `moveEnd` for that write (`View.prototype.checkForCameraUpdates`).
 * Only a `moveEnd` whose live pose still equals the pose just applied is
 * dropped, so a user gesture that follows a programmatic write is never eaten.
 *
 * Surface rebind: a subscription that is still live when its surface is
 * disposed is parked by token and adopted again by the next registration of
 * that token. An already-cancelled subscription is discarded, never revived.
 */
import React from 'react'
import { defaultExtensionRegistry } from './extension-registry.js'
import { openEarthPanel } from '../ui/tool-row.js'

const noop = () => {}
const defaultRaf = (callback) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(callback) : setTimeout(callback, 16)
const defaultCaf = (handle) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(handle) : clearTimeout(handle))

/** `null` is a meaningful selection value, so it gets its own key component. */
const part = (value) => (value === null || value === undefined ? 'null' : String(value))
const selectionKey = (selection) =>
  selection === null || selection === undefined
    ? 'null'
    : [part(selection.kind), part(selection.created_at), part(selection.ring?.length), part(selection.ring?.[0]?.[0]), part(selection.ring?.[0]?.[1])].join('|')
const layersKey = (layers) =>
  (Array.isArray(layers) ? layers : []).map((layer) => `${part(layer?.id)}:${part(layer?.visible)}`).join('|')
/** Polling only ships public layer fields; the Cesium objects stay internal. */
const layerViews = (layers) =>
  (Array.isArray(layers) ? layers : []).map((layer) => ({ id: layer?.id, name: layer?.name, visible: layer?.visible }))
/** Poll buckets hold subscription objects (not bare callbacks), so a disposal
 * can park each one under the token that resolves to its surface again. */
const makePollState = () => ({ listeners: new Set(), timer: null, lastKey: undefined })
const POLL_KINDS = Object.freeze(['selection', 'layers'])
const makePollBucket = () => ({ selection: new Set(), layers: new Set() })

/**
 * Echo detection: a Cesium `moveEnd` is the echo of a programmatic pose only
 * while the live pose still equals the pose that call wrote. Cesium raises the
 * event `cameraEventWaitTime` (500 ms by default) after the camera stops, so the
 * marker must outlive that delay; the drop budget and the TTL keep a stuck
 * marker from ever suppressing user gestures permanently.
 */
const ECHO_MAX_DROPS = 2
const ECHO_TTL_MS = 1500
const ECHO_TOLERANCE = Object.freeze({
  headingDeg: 1e-3,
  pitchDeg: 1e-3,
  rangeRelative: 1e-6,
  rangeMinM: 1e-3,
  offsetM: 1e-3,
})

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const isTriple = (value) =>
  value !== null &&
  value !== undefined &&
  value.length === 3 &&
  isFiniteNumber(value[0]) &&
  isFiniteNumber(value[1]) &&
  isFiniteNumber(value[2])

/** Shortest angular distance, so 359.9° and 0.1° are 0.2° apart. */
const headingDeltaDeg = (a, b) => {
  const delta = Math.abs(a - b) % 360
  return Math.min(delta, 360 - delta)
}

/**
 * True when `current` is still the pose `applied` was written with. Only the
 * fields `applyCameraPose` drives are compared — heading, pitch, range and the
 * target offset; a pose apply never writes the field of view.
 */
const posesEqual = (current, applied) => {
  if (current === null || current === undefined || applied === null || applied === undefined) return false
  if (!isFiniteNumber(current.headingDeg) || !isFiniteNumber(applied.headingDeg)) return false
  if (headingDeltaDeg(current.headingDeg, applied.headingDeg) > ECHO_TOLERANCE.headingDeg) return false
  if (!isFiniteNumber(current.pitchDeg) || !isFiniteNumber(applied.pitchDeg)) return false
  if (Math.abs(current.pitchDeg - applied.pitchDeg) > ECHO_TOLERANCE.pitchDeg) return false
  if (!isFiniteNumber(current.rangeM) || !isFiniteNumber(applied.rangeM)) return false
  const rangeTolerance = Math.max(ECHO_TOLERANCE.rangeMinM, Math.abs(applied.rangeM) * ECHO_TOLERANCE.rangeRelative)
  if (Math.abs(current.rangeM - applied.rangeM) > rangeTolerance) return false
  const currentOffset = current.targetOffsetEnu
  const appliedOffset = applied.targetOffsetEnu
  // A partial pose (fixture or a caller-provided object) has no offset to
  // compare; heading/pitch/range already identify the view.
  if (isTriple(currentOffset) && isTriple(appliedOffset)) {
    for (let i = 0; i < 3; i += 1) {
      if (Math.abs(currentOffset[i] - appliedOffset[i]) > ECHO_TOLERANCE.offsetM) return false
    }
  }
  return true
}

export function createExtensionBridge(options = {}) {
  const registry = options.registry ?? defaultExtensionRegistry
  const raf = options.raf ?? defaultRaf
  const caf = options.caf ?? defaultCaf
  const setIntervalFn = options.setIntervalFn ?? ((callback, ms) => setInterval(callback, ms))
  const clearIntervalFn = options.clearIntervalFn ?? ((handle) => clearInterval(handle))
  const pollMs = Number.isFinite(options.pollMs) ? options.pollMs : 500
  const now = options.now ?? (() => Date.now())
  const surfaces = new Map()
  // Camera subscriptions that arrived before their surface registered; keyed by
  // the token that will resolve to it (surfaceId or sessionId).
  const pendingCameraSubs = new Map()
  // Selection/layer subscriptions and occlusion reports share the same "not yet"
  // window: a child overlay's effect runs before the panel registers its surface.
  const pendingPollSubs = new Map()
  const pendingOccluded = new Map()
  let seq = 0

  /** Exact surfaceId first, then the newest live surface of that session. */
  const resolveSurface = (token) => {
    if (typeof token !== 'string' || token === '') return null
    const exact = surfaces.get(token)
    if (exact !== undefined) return exact
    let latest = null
    for (const record of surfaces.values()) {
      if (record.sessionId === token && (latest === null || record.seq > latest.seq)) latest = record
    }
    return latest
  }

  const callSurface = (token, method, args) => {
    const record = resolveSurface(token)
    if (record === null) return Promise.resolve(null)
    try {
      return Promise.resolve(record[method](...args))
    } catch (error) {
      return Promise.reject(error)
    }
  }

  const flushCameraFrame = (record) => {
    record.frameScheduled = false
    record.frameHandle = null
    if (record.disposed) return
    for (const { anchorWgs84, listener, cancelled } of [...record.cameraSubs]) {
      if (cancelled) continue
      let pose = null
      try { pose = record.readPose(anchorWgs84) } catch { /* broken reader */ }
      try { listener(pose) } catch { /* broken listener */ }
    }
  }

  /** Forget the echo marker; every later `moveEnd` is a real move. */
  const clearEcho = (record) => {
    record.lastAppliedPose = null
    record.lastAppliedAnchor = null
    record.echoDrops = 0
    record.echoAppliedAt = 0
  }

  /** Remember the pose a programmatic apply produced. No usable pose means no
   * marker: an unknown echo is forwarded rather than risking a swallowed gesture. */
  const markAppliedPose = (record, anchorWgs84, appliedPose) => {
    const usable = appliedPose !== null && typeof appliedPose === 'object'
    record.lastAppliedPose = usable ? appliedPose : null
    record.lastAppliedAnchor = usable ? anchorWgs84 : null
    record.echoDrops = 0
    record.echoAppliedAt = usable ? now() : 0
  }

  /**
   * Consume one camera event as the echo of the last `setCameraPose`, if any.
   * The budget and the TTL bound the suppression: past either limit the marker
   * is dropped and the event is forwarded as a normal move.
   */
  const consumeEcho = (record) => {
    const applied = record.lastAppliedPose
    if (applied === null) return false
    if (record.echoDrops >= ECHO_MAX_DROPS || now() - record.echoAppliedAt > ECHO_TTL_MS) {
      clearEcho(record)
      return false
    }
    let current = null
    try { current = record.readPose(record.lastAppliedAnchor) } catch { /* broken reader */ }
    if (!posesEqual(current, applied)) {
      // The camera moved somewhere else: a real gesture, never an echo.
      clearEcho(record)
      return false
    }
    record.echoDrops += 1
    return true
  }

  const handleCameraMove = (record) => {
    if (record.disposed) return
    if (consumeEcho(record)) return
    if (record.frameScheduled) return
    record.frameScheduled = true
    record.frameHandle = raf(() => flushCameraFrame(record))
  }

  const releaseCamera = (record) => {
    record.unsubscribeCamera?.()
    record.unsubscribeCamera = null
    record.cameraSubs.clear()
    if (record.frameScheduled) caf(record.frameHandle)
    record.frameScheduled = false
    record.frameHandle = null
  }

  /** Park every still-live camera subscription by token so a re-registration
   * of that token adopts it again; cancelled ones are dropped. Returns the
   * tokens so a surface that is already registered can take them over at once. */
  const parkCameraSubs = (record) => {
    const tokens = []
    for (const subscription of [...record.cameraSubs]) {
      if (subscription.cancelled) continue
      subscription.record = null
      const bucket = pendingCameraSubs.get(subscription.token) ?? new Set()
      pendingCameraSubs.set(subscription.token, bucket)
      bucket.add(subscription)
      tokens.push(subscription.token)
    }
    releaseCamera(record)
    return tokens
  }

  /** Attach the single underlying camera listener, unless one is live already. */
  const syncCamera = (record) => {
    if (record.disposed || record.unsubscribeCamera !== null || record.cameraSubs.size === 0) return
    record.unsubscribeCamera = record.onCameraMove(() => handleCameraMove(record)) ?? null
  }

  /** A fresh registration takes over the subscriptions parked for its tokens. */
  const adoptPendingCamera = (record) => {
    for (const [token, bucket] of [...pendingCameraSubs]) {
      if (resolveSurface(token) !== record) continue
      pendingCameraSubs.delete(token)
      for (const subscription of bucket) {
        if (subscription.cancelled) continue
        subscription.record = record
        record.cameraSubs.add(subscription)
      }
    }
    syncCamera(record)
  }

  /** A surface that goes away leaves no subscription parked for its token. */
  const dropPendingCamera = (record) => {
    for (const [token, bucket] of [...pendingCameraSubs]) {
      if (resolveSurface(token) !== record) continue
      for (const subscription of bucket) subscription.cancelled = true
      pendingCameraSubs.delete(token)
    }
  }

  const onCameraChange = (token, anchorWgs84, listener) => {
    if (typeof token !== 'string' || token === '' || typeof listener !== 'function') return noop
    const record = resolveSurface(token)
    const subscription = { token, anchorWgs84, listener, record, cancelled: false }
    if (record !== null) {
      record.cameraSubs.add(subscription)
      syncCamera(record)
    } else {
      // Child effects subscribe before the panel's own effect registers it, so a
      // missing surface is a "not yet", never a dropped subscription.
      const bucket = pendingCameraSubs.get(token) ?? new Set()
      pendingCameraSubs.set(token, bucket)
      bucket.add(subscription)
    }
    return () => {
      if (subscription.cancelled) return
      subscription.cancelled = true
      const owner = subscription.record
      if (owner !== null) {
        if (owner.cameraSubs.delete(subscription) && owner.cameraSubs.size === 0) releaseCamera(owner)
        return
      }
      const bucket = pendingCameraSubs.get(token)
      if (bucket === undefined) return
      bucket.delete(subscription)
      if (bucket.size === 0) pendingCameraSubs.delete(token)
    }
  }

  const getCameraPose = (token, anchorWgs84) => {
    const record = resolveSurface(token)
    if (record === null) return null
    try { return record.readPose(anchorWgs84) } catch { return null }
  }

  const setCameraPose = (token, anchorWgs84, pose) => {
    const record = resolveSurface(token)
    if (record === null) return null
    if (record.occluded) {
      record.pendingPose = { anchorWgs84, pose }
      return record.lastPose ?? null
    }
    record.lastPose = record.applyPose(anchorWgs84, pose)
    markAppliedPose(record, anchorWgs84, record.lastPose)
    return record.lastPose
  }

  const setOverlayOccluded = (token, occluded) => {
    const record = resolveSurface(token)
    if (record === null) {
      // A child effect reports before the panel's own effect registers the
      // surface; keep the latest flag for that token and apply it on adoption.
      if (typeof token === 'string' && token !== '') pendingOccluded.set(token, Boolean(occluded))
      return false
    }
    record.occluded = Boolean(occluded)
    if (record.occluded || record.pendingPose === null) return true
    // Hidden while the user moved the camera: replay the requested pose now.
    const { anchorWgs84, pose } = record.pendingPose
    record.pendingPose = null
    try {
      record.lastPose = record.applyPose(anchorWgs84, pose)
      markAppliedPose(record, anchorWgs84, record.lastPose)
    } catch { /* keep last pose */ }
    return true
  }

  const runPoll = (record, kind) => {
    const state = record.polls[kind]
    if (state.listeners.size === 0) return
    let value = null
    try { value = kind === 'selection' ? record.getSelection() : record.getLayers() } catch { return }
    const key = kind === 'selection' ? selectionKey(value) : layersKey(value)
    if (key === state.lastKey) return
    state.lastKey = key
    const payload = kind === 'selection' ? (value ?? null) : layerViews(value)
    for (const subscription of [...state.listeners]) {
      if (subscription.cancelled) continue
      try { subscription.listener(payload) } catch { /* a throwing listener must not stop the poll */ }
    }
  }

  const stopPoll = (record, kind) => {
    const state = record.polls[kind]
    if (state.timer === null) return
    clearIntervalFn(state.timer)
    state.timer = null
    state.lastKey = undefined
  }

  /** Start the one interval backing a kind; a live timer and its key survive. */
  const startPoll = (record, kind) => {
    const state = record.polls[kind]
    if (state.timer !== null) return
    state.lastKey = undefined
    state.timer = setIntervalFn(() => runPoll(record, kind), pollMs)
  }

  const parkPoll = (token, kind, subscription) => {
    const bucket = pendingPollSubs.get(token) ?? makePollBucket()
    pendingPollSubs.set(token, bucket)
    bucket[kind].add(subscription)
  }

  const unparkPoll = (subscription) => {
    const bucket = pendingPollSubs.get(subscription.token)
    if (bucket === undefined) return
    bucket[subscription.kind].delete(subscription)
    if (bucket.selection.size === 0 && bucket.layers.size === 0) pendingPollSubs.delete(subscription.token)
  }

  /** A fresh registration starts the polls parked for its tokens and delivers
   * their first frame, exactly like the first tick a live subscriber gets. */
  const adoptPendingPolls = (record) => {
    for (const [token, bucket] of [...pendingPollSubs]) {
      if (resolveSurface(token) !== record) continue
      pendingPollSubs.delete(token)
      for (const kind of POLL_KINDS) {
        if (bucket[kind].size === 0) continue
        const state = record.polls[kind]
        for (const subscription of bucket[kind]) {
          if (subscription.cancelled) continue
          subscription.record = record
          state.listeners.add(subscription)
        }
        if (state.listeners.size === 0) continue
        startPoll(record, kind)
        runPoll(record, kind)
      }
    }
  }

  /** Park every still-live poll subscription by token; cancelled ones are
   * dropped. Returns the tokens so a live surface can take them over at once. */
  const parkPollSubs = (record) => {
    const tokens = []
    for (const kind of POLL_KINDS) {
      const state = record.polls[kind]
      for (const subscription of [...state.listeners]) {
        if (subscription.cancelled) continue
        subscription.record = null
        parkPoll(subscription.token, kind, subscription)
        tokens.push(subscription.token)
      }
      stopPoll(record, kind)
      state.listeners.clear()
    }
    return tokens
  }

  /** A surface registered before the old one's cleanup already resolves a
   * parked token: hand the subscription over instead of orphaning it. */
  const rehomeParked = (tokens) => {
    for (const token of new Set(tokens)) {
      const target = resolveSurface(token)
      if (target === null) continue
      adoptPendingCamera(target)
      adoptPendingPolls(target)
    }
  }

  /** A surface that goes away leaves no poll subscription parked for its token. */
  const dropPendingPolls = (record) => {
    for (const [token, bucket] of [...pendingPollSubs]) {
      if (resolveSurface(token) !== record) continue
      for (const kind of POLL_KINDS) {
        for (const subscription of bucket[kind]) subscription.cancelled = true
      }
      pendingPollSubs.delete(token)
    }
  }

  /** Occlusion reported before registration is replayed on the fresh record. */
  const adoptPendingOccluded = (record) => {
    for (const [token, occluded] of [...pendingOccluded]) {
      if (resolveSurface(token) !== record) continue
      pendingOccluded.delete(token)
      record.occluded = occluded
    }
  }

  /** A surface that goes away leaves no occlusion flag parked for its token. */
  const dropPendingOccluded = (record) => {
    for (const token of [...pendingOccluded.keys()]) {
      if (resolveSurface(token) === record) pendingOccluded.delete(token)
    }
  }

  const subscribePoll = (token, kind, listener) => {
    if (typeof token !== 'string' || token === '' || typeof listener !== 'function') return noop
    const record = resolveSurface(token)
    const subscription = { token, kind, listener, record, cancelled: false }
    if (record !== null) {
      record.polls[kind].listeners.add(subscription)
      startPoll(record, kind)
    } else {
      // Child effects subscribe before the panel's own effect registers it, so a
      // missing surface is a "not yet", never a dropped subscription.
      parkPoll(token, kind, subscription)
    }
    return () => {
      if (subscription.cancelled) return
      subscription.cancelled = true
      const owner = subscription.record
      if (owner !== null) {
        const state = owner.polls[kind]
        if (state.listeners.delete(subscription) && state.listeners.size === 0) stopPoll(owner, kind)
        return
      }
      unparkPoll(subscription)
    }
  }

  const registerSurface = (input = {}) => {
    const record = input ?? {}
    const surfaceId = record.surfaceId
    if (typeof surfaceId !== 'string' || surfaceId === '') {
      throw new Error('[invalid_surface] surfaceId must be a non-empty string')
    }
    if (surfaces.has(surfaceId)) throw new Error(`[duplicate_surface] ${surfaceId}`)
    // Bridge-owned state stays on the record, so resolveSurface returns the
    // very object the surface registered.
    Object.assign(record, {
      seq: ++seq,
      sessionId: typeof record.sessionId === 'string' ? record.sessionId : null,
      docked: record.docked === true,
      cameraSubs: new Set(), unsubscribeCamera: null, pendingPose: null,
      lastPose: null, occluded: false,
      lastAppliedPose: null, lastAppliedAnchor: null, echoDrops: 0, echoAppliedAt: 0,
      frameScheduled: false, frameHandle: null, disposed: false,
      polls: { selection: makePollState(), layers: makePollState() },
    })
    surfaces.set(surfaceId, record)
    adoptPendingCamera(record)
    adoptPendingPolls(record)
    adoptPendingOccluded(record)
    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      record.disposed = true
      // Unhook first: the pending drops below must not claim the subscriptions
      // parked for a future registration of this token.
      if (surfaces.get(surfaceId) === record) surfaces.delete(surfaceId)
      const cameraTokens = parkCameraSubs(record)
      const pollTokens = parkPollSubs(record)
      dropPendingCamera(record)
      dropPendingPolls(record)
      dropPendingOccluded(record)
      record.pendingPose = null
      clearEcho(record)
      rehomeParked([...cameraTokens, ...pollTokens])
    }
  }

  const openPanel = () => {
    try { openEarthPanel() } catch { /* no mounted sidebar/layout service */ }
  }

  return {
    version: '1.0',
    registerOverlay: (entry) => registry.registerOverlay(entry),
    registerToolsSection: (entry) => registry.registerToolsSection(entry),
    registerSurface,
    resolveSurface,
    getCameraPose,
    setCameraPose,
    onCameraChange,
    onSelectionChange: (token, listener) => subscribePoll(token, 'selection', listener),
    onLayersChange: (token, listener) => subscribePoll(token, 'layers', listener),
    flyTo: (token, args) => callSurface(token, 'flyTo', [args]),
    setLayerVisible: (token, layer, visible) => callSurface(token, 'setLayerVisible', [layer, visible]),
    loadLayer: (token, args) => callSurface(token, 'loadLayer', [args]),
    openPanel,
    setOverlayOccluded,
  }
}

/** The singleton mounted into the Cordis `digitalEarthClient` service. */
export const defaultExtensionBridge = createExtensionBridge()

/** Public service object: no `reset` / `registerSurface` — those are internal. */
export const digitalEarthClientApi = Object.freeze({
  version: '1.0',
  registerOverlay: defaultExtensionBridge.registerOverlay,
  registerToolsSection: defaultExtensionBridge.registerToolsSection,
  getCameraPose: defaultExtensionBridge.getCameraPose,
  setCameraPose: defaultExtensionBridge.setCameraPose,
  onCameraChange: defaultExtensionBridge.onCameraChange,
  onSelectionChange: defaultExtensionBridge.onSelectionChange,
  onLayersChange: defaultExtensionBridge.onLayersChange,
  flyTo: defaultExtensionBridge.flyTo,
  setLayerVisible: defaultExtensionBridge.setLayerVisible,
  loadLayer: defaultExtensionBridge.loadLayer,
  openPanel: defaultExtensionBridge.openPanel,
  setOverlayOccluded: defaultExtensionBridge.setOverlayOccluded,
})

// One stable id per mounted panel; the effect below follows the session.
let surfaceCounter = 0

/** Register one ViewerSurface; proxies read `depsRef.current` so the latest
 * closures are used without re-registering on every render. */
export function useSurfaceExtensionBinding(deps = {}) {
  const surfaceIdRef = React.useRef(null)
  if (surfaceIdRef.current === null) surfaceIdRef.current = `mv-surface-${++surfaceCounter}`
  const depsRef = React.useRef(deps)
  depsRef.current = deps
  const sessionId = typeof deps.sessionId === 'string' ? deps.sessionId : null
  React.useEffect(() => {
    const current = () => depsRef.current ?? {}
    return defaultExtensionBridge.registerSurface({
      surfaceId: surfaceIdRef.current,
      sessionId,
      docked: current().docked === true,
      readPose: (anchorWgs84) => current().readPose?.(anchorWgs84) ?? null,
      applyPose: (anchorWgs84, pose) => current().applyPose?.(anchorWgs84, pose),
      getSelection: () => current().getSelection?.() ?? null,
      getLayers: () => current().getLayers?.() ?? [],
      flyTo: (args) => current().flyTo?.(args) ?? null,
      setLayerVisible: (layer, visible) => current().setLayerVisible?.(layer, visible),
      loadLayer: (args) => current().loadLayer?.(args),
      onCameraMove: (callback) => current().onCameraMove?.(callback) ?? noop,
    })
  }, [deps.sessionId])
  return surfaceIdRef.current
}
