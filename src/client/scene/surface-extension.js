/**
 * scene/surface-extension.js — the thin adapter between one mounted ViewerSurface
 * and the public surface contract read by extension-bridge.js.
 *
 * ViewerSurface owns the refs and handlers; the bridge owns registration, camera
 * throttling and polling. This module only translates shapes:
 *   - handles may carry either lazy getters or the panel's refs; the refs form
 *     keeps the panel call site from repeating `() => ref.current` for every
 *     dependency while still reading `.current` at call time;
 *   - `readPose` / `applyPose` delegate to the pure camera-pose helpers;
 *   - `getLayers` strips every private field (tileset, URL, source) so no Cesium
 *     object can leave the panel through the extension service;
 *   - the public `loadLayer(args)` object form is adapted exactly once, here,
 *     onto the panel's positional `loadTileset(url, name, source, options)`;
 *   - `flyTo(args)` accepts three shapes in this order: `{ layerId }`, then
 *     `{ view }`, then the bare `{ lon, lat, height, heading, pitch }` object the
 *     `fly` command takes (Stage 2 forwards `flyArgs` unchanged); every shape
 *     resolves to the same `true` flown / `false` refused verdict, and only a
 *     missing handler's `undefined` is folded to `null`;
 *   - `onCameraMove` shares one `moveEnd` dispatcher and, until Cesium boots,
 *     waits on the panel's `subscribeViewerReady` signal instead of polling.
 *
 * Every handle is a getter, so a call made before Cesium has booted sees `null`
 * and collapses to a null/no-op result instead of a stale render-time snapshot.
 */
import { applyCameraPose, readCameraPose } from './camera-pose.js'
import { useSurfaceExtensionBinding } from './extension-bridge.js'

const noop = () => {}

/** Defaults mirror the `fly` command (`command-bridge.js`) before its clamp. */
const FLY_VIEW_DEFAULTS = Object.freeze({ height: 1500, heading: 0, pitch: -45 })

/** Strict finite-number fallback: strings and NaN must never become a view. */
const finiteOr = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

/** Build the lazy dependency object `useSurfaceExtensionBinding` registers. */
export function buildSurfaceDeps(handles = {}) {
  const {
    sessionId = null,
    docked = false,
    cesiumRef,
    viewerRef,
    layersRef,
    getCesium = () => cesiumRef?.current,
    getViewer = () => viewerRef?.current,
    getLayers = () => layersRef?.current,
    getSelection,
    flyToLayer,
    flyToView,
    setLayerVisible,
    loadTileset,
    subscribeViewerReady,
  } = handles

  const layerRows = () => getLayers() ?? []

  // Camera: every listener shares one `moveEnd` dispatcher, which is attached
  // only once the viewer exists. `subscribeViewerReady` (supplied by the panel)
  // bridges the boot gap — never a timer, so no listener is ever polled.
  const cameraListeners = new Set()
  let cameraEvent = null
  let releaseReady = null
  const dispatchCameraMove = () => {
    for (const callback of [...cameraListeners]) {
      try { callback() } catch { /* a throwing overlay must not stop the frame */ }
    }
  }
  const attachCamera = () => {
    if (cameraEvent !== null || cameraListeners.size === 0) return
    const event = getViewer()?.camera?.moveEnd
    if (!event) return
    cameraEvent = event
    event.addEventListener(dispatchCameraMove)
  }
  const detachCamera = () => {
    cameraEvent?.removeEventListener(dispatchCameraMove)
    cameraEvent = null
    releaseReady?.()
    releaseReady = null
  }
  const waitForViewer = () => {
    if (releaseReady !== null || cameraEvent !== null || typeof subscribeViewerReady !== 'function') return
    let waiting = true
    const release = subscribeViewerReady(() => {
      if (!waiting) return
      waiting = false
      releaseReady = null
      attachCamera()
    })
    if (waiting && typeof release === 'function') releaseReady = release
  }

  return {
    sessionId,
    docked,
    readPose: (anchor) => readCameraPose(getCesium(), getViewer(), anchor),
    applyPose: (anchor, pose) => applyCameraPose(getCesium(), getViewer(), anchor, pose),
    getSelection: () => getSelection() ?? null,
    getLayers: () => (getLayers() ?? []).map(({ id, name, visible }) => ({ id, name, visible })),
    flyTo: (args) => {
      // Same boolean contract as the bare-camera branch below: `?? null` only
      // folds a handler that returns `undefined`, never a legitimate `false`
      // (a refusal must stay observable so the caller can fall back).
      if (args?.layerId) return flyToLayer(args.layerId) ?? null
      if (args?.view) return flyToView(args.view) ?? null
      // Stage 2 implements `flyTo(sessionId, flyArgs)` with the same bare
      // coordinate object it hands to `runCommand('fly', ...)`, so treat
      // `{ lon, lat, ... }` as a camera view instead of dropping it silently.
      // Range checks stay downstream in `normalizeBookmarkView`/`flyToBookmark`.
      if (Number.isFinite(args?.lon) && Number.isFinite(args?.lat)) {
        const view = {
          lon: args.lon,
          lat: args.lat,
          height: finiteOr(args.height, FLY_VIEW_DEFAULTS.height),
          heading: finiteOr(args.heading, FLY_VIEW_DEFAULTS.heading),
          pitch: finiteOr(args.pitch, FLY_VIEW_DEFAULTS.pitch),
        }
        return flyToView(view) ?? null
      }
      return null
    },
    setLayerVisible: (token, visible) => {
      if (typeof token !== 'string' || token === '') return null
      const rows = layerRows()
      // Exact id first, then an exact case-insensitive name (never a substring).
      const row =
        rows.find((item) => item.id === token) ??
        rows.find((item) => String(item.name).toLowerCase() === token.toLowerCase())
      if (!row) return null
      setLayerVisible(row.id, Boolean(visible))
      return { id: row.id, visible: Boolean(visible) }
    },
    loadLayer: (args) => {
      const url = args?.url
      if (typeof url !== 'string' || url === '') return null
      return loadTileset(url, typeof args.name === 'string' ? args.name : '', args.source ?? null, { fly: args.fly !== false })
    },
    onCameraMove: (callback) => {
      if (typeof callback !== 'function') return noop
      cameraListeners.add(callback)
      attachCamera()
      if (cameraEvent === null) waitForViewer()
      return () => {
        if (!cameraListeners.delete(callback)) return
        if (cameraListeners.size === 0) detachCamera()
      }
    },
  }
}

/** Register this panel's surface; returns the stable `surfaceId` for UI props. */
export function useViewerSurfaceExtension(handles) {
  return useSurfaceExtensionBinding(buildSurfaceDeps(handles))
}

/**
 * One-shot "Cesium is up" signal. The waiter set lives on the panel's own
 * `viewerRef`, so it survives re-renders without a second hook. `onViewerReady`
 * calls back immediately when the viewer already exists (and returns a no-op
 * disposer), otherwise at `announceViewerReady`.
 */
export function onViewerReady(viewerRef, callback) {
  if (typeof callback !== 'function') return noop
  if (viewerRef.current !== null) { callback(viewerRef.current); return noop }
  const waiters = viewerRef.waiters ?? (viewerRef.waiters = new Set())
  waiters.add(callback)
  return () => waiters.delete(callback)
}

/** Resolve every pending `onViewerReady` waiter; call right after boot. */
export function announceViewerReady(viewerRef, viewer) {
  const waiters = viewerRef.waiters
  if (waiters === undefined) return
  for (const callback of [...waiters]) { try { callback(viewer) } catch { /* one bad waiter */ } }
  waiters.clear()
}
