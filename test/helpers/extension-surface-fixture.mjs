/**
 * Shared fakes for the extension seam.
 *
 * `makeSurfaceRecord` stands in for one ViewerSurface registration, and the two
 * clocks give the bridge deterministic time: a manual rAF queue and a fake
 * interval that only fires when the test ticks it. Both the S1-T4 unit suite and
 * the later contract suite build on this fixture so the fakes cannot drift.
 */

let surfaceSeq = 0

/**
 * A surface record that records every call. Mutate `record.selection`,
 * `record.layers` and `record.pose` between polls, and call `emitCameraMove()`
 * to drive the registered camera listener.
 */
export function makeSurfaceRecord(overrides = {}) {
  const calls = {
    readPose: [],
    applyPose: [],
    getSelection: [],
    getLayers: [],
    flyTo: [],
    setLayerVisible: [],
    loadLayer: [],
    onCameraMove: [],
  }
  const cameraListeners = new Set()
  const record = {
    surfaceId: `surface-${++surfaceSeq}`,
    sessionId: null,
    docked: false,
    pose: { headingDeg: 0, pitchDeg: -45, rangeM: 1000, targetOffsetEnu: [0, 0, 0], fovDeg: 60 },
    selection: null,
    layers: [],
    calls,
    readPose(anchorWgs84) {
      calls.readPose.push(anchorWgs84)
      return record.pose
    },
    applyPose(anchorWgs84, pose) {
      calls.applyPose.push({ anchorWgs84, pose })
      record.pose = pose
      return pose
    },
    getSelection() {
      calls.getSelection.push(true)
      return record.selection
    },
    getLayers() {
      calls.getLayers.push(true)
      return record.layers
    },
    flyTo(args) {
      calls.flyTo.push(args)
      return Promise.resolve({ ok: true, args })
    },
    setLayerVisible(layer, visible) {
      calls.setLayerVisible.push({ layer, visible })
      return Promise.resolve(true)
    },
    loadLayer(args) {
      calls.loadLayer.push(args)
      return Promise.resolve({ ok: true, args })
    },
    onCameraMove(callback) {
      calls.onCameraMove.push(callback)
      cameraListeners.add(callback)
      return () => cameraListeners.delete(callback)
    },
    emitCameraMove() {
      for (const callback of [...cameraListeners]) callback()
    },
    cameraListenerCount: () => cameraListeners.size,
  }
  return Object.assign(record, overrides)
}

/** Manual requestAnimationFrame queue: frames run only on `flush()`. */
export function makeManualScheduler() {
  let nextId = 0
  const queue = new Map()
  return {
    raf(callback) {
      const id = ++nextId
      queue.set(id, callback)
      return id
    },
    caf(id) {
      queue.delete(id)
    },
    flush() {
      const pending = [...queue.values()]
      queue.clear()
      for (const callback of pending) callback(0)
      return pending.length
    },
    pendingCount: () => queue.size,
  }
}

/** Fake interval clock: `tick()` fires every live timer, `cleared` records ids. */
export function makeFakeInterval() {
  let nextId = 0
  const timers = new Map()
  const cleared = []
  return {
    cleared,
    setIntervalFn(callback, ms) {
      const id = ++nextId
      timers.set(id, { callback, ms })
      return id
    },
    clearIntervalFn(id) {
      cleared.push(id)
      timers.delete(id)
    },
    tick() {
      const running = [...timers.values()]
      for (const timer of running) timer.callback()
      return running.length
    },
    activeCount: () => timers.size,
  }
}
