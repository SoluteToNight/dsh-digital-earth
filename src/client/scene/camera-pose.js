/**
 * scene/camera-pose.js — canonical ENU camera pose math & exact figure pose helpers.
 *
 * Heading is clockwise from north, pitch below the horizon, range to the look-at
 * target and targetOffsetEnu is that target in the anchor's ENU metres. Cesium is
 * injected (never imported) so the maths stays pure and runs in Node. Heading and
 * pitch use the TARGET's ENU frame: at a 1000 m planar offset the anchor frame is
 * off by ~3.1e-2 deg (the link needs 1e-4), the target frame by ~1e-8.
 *
 * `fovDeg` is Cesium's raw `frustum.fov`, which is the HORIZONTAL angle on a
 * landscape viewport, while `fovVerticalDeg` is the vertical counterpart. The two
 * axes differ by `2·atan(tan(fov/2)/aspectRatio)`, so any consumer that compares
 * against a vertical fov (a three.js PerspectiveCamera) must read the second one.
 */
const MIN_PITCH_DEG = -89
const MAX_PITCH_DEG = -1
const DEFAULT_FOV_DEG = 60
const RAD_TO_DEG = 180 / Math.PI
const DEG_TO_RAD = Math.PI / 180

const DEFAULT_CAMERA_POSE = Object.freeze({
  headingDeg: 0,
  pitchDeg: -45,
  rangeM: 1000,
  fovDeg: 60,
  fovVerticalDeg: 60,
  targetOffsetEnu: Object.freeze([0, 0, 0]),
})

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/** True for an array-like of exactly three finite numbers. */
function isTriple(value) {
  if (value === null || value === undefined || value.length !== 3) return false
  for (let i = 0; i < 3; i += 1) if (!isFiniteNumber(value[i])) return false
  return true
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const toDegrees = (radians) => radians * RAD_TO_DEG
const toRadians = (degrees) => degrees * DEG_TO_RAD
/** Wrap any degree value into [0, 360). */
const normalizeHeading = (degrees) => ((degrees % 360) + 360) % 360

/**
 * Vertical fov (radians) of a Cesium perspective frustum. Cesium keeps the
 * HORIZONTAL angle in `frustum.fov` whenever the viewport is wider than tall and
 * derives the vertical one internally as
 * `2·atan(tan(fov/2)/aspectRatio)`; a portrait viewport (aspectRatio <= 1) keeps
 * `fov` as the vertical angle, which Cesium's own `fovy` getter mirrors. An
 * unknown or unusable aspect ratio cannot be corrected, so the input is returned
 * unchanged rather than divided by a guessed ratio.
 */
function verticalFovRadians(fov, aspectRatio) {
  if (!isFiniteNumber(aspectRatio) || aspectRatio <= 0 || aspectRatio <= 1) return fov
  return 2 * Math.atan(Math.tan(fov / 2) / aspectRatio)
}

/** East/north/up frame at `[lonDeg, latDeg, heightM]`, or null on unusable input. */
export function buildEnuFrame(Cesium, anchorWgs84) {
  if (!Cesium || !Cesium.Cartesian3 || !Cesium.Transforms || !Cesium.Matrix4) return null
  if (!isTriple(anchorWgs84)) return null
  const originEcef = Cesium.Cartesian3.fromDegrees(anchorWgs84[0], anchorWgs84[1], anchorWgs84[2])
  if (!originEcef) return null
  const enuToEcef = Cesium.Transforms.eastNorthUpToFixedFrame(originEcef)
  if (!enuToEcef) return null
  const ecefToEnu = Cesium.Matrix4.inverse(enuToEcef, new Cesium.Matrix4())
  if (!ecefToEnu) return null
  return { originEcef, enuToEcef, ecefToEnu }
}

/**
 * Read the live camera as a frozen `{ headingDeg, pitchDeg, rangeM,
 * targetOffsetEnu, fovDeg, fovVerticalDeg }` (heading in [0, 360), pitch in
 * [-89, -1], range >= 1 m), or null. Target = view-ray ∩ anchor plane
 * (`z_enu = 0`), else one |camera→anchor| along the view direction when the ray
 * never crosses it.
 */
export function readCameraPose(Cesium, viewer, anchorWgs84) {
  const camera = viewer?.camera
  if (!Cesium || !camera || !camera.positionWC || !camera.directionWC) return null
  const frame = buildEnuFrame(Cesium, anchorWgs84)
  if (!frame) return null

  // Position is a POINT; the direction must use the vector variant, otherwise
  // the matrix translation would leak into it.
  const camEnu = Cesium.Matrix4.multiplyByPoint(frame.ecefToEnu, camera.positionWC, new Cesium.Cartesian3())
  const dirEnu = Cesium.Matrix4.multiplyByPointAsVector(frame.ecefToEnu, camera.directionWC, new Cesium.Cartesian3())
  if (!camEnu || !dirEnu) return null

  const t = -camEnu.z / dirEnu.z
  let target
  let range
  if (Number.isFinite(t) && t > 0) {
    target = new Cesium.Cartesian3(camEnu.x + t * dirEnu.x, camEnu.y + t * dirEnu.y, camEnu.z + t * dirEnu.z)
    range = t
  } else {
    const distance = Cesium.Cartesian3.magnitude(camEnu)
    if (!Number.isFinite(distance) || distance === 0) return null
    const direction = Cesium.Cartesian3.normalize(dirEnu, new Cesium.Cartesian3())
    target = new Cesium.Cartesian3(camEnu.x + direction.x * distance, camEnu.y + direction.y * distance, camEnu.z + direction.z * distance)
    range = distance
  }

  const targetWorld = Cesium.Matrix4.multiplyByPoint(frame.enuToEcef, target, new Cesium.Cartesian3())
  const targetFrame = Cesium.Transforms.eastNorthUpToFixedFrame(targetWorld)
  if (!targetFrame) return null
  const targetEcefToEnu = Cesium.Matrix4.inverse(targetFrame, new Cesium.Matrix4())
  if (!targetEcefToEnu) return null
  const dirTargetEnu = Cesium.Matrix4.multiplyByPointAsVector(targetEcefToEnu, camera.directionWC, new Cesium.Cartesian3())
  const dirLength = Cesium.Cartesian3.magnitude(dirTargetEnu)
  if (!Number.isFinite(dirLength) || dirLength === 0) return null
  const east = dirTargetEnu.x / dirLength
  const north = dirTargetEnu.y / dirLength
  const up = dirTargetEnu.z / dirLength

  const headingDeg = normalizeHeading(toDegrees(Math.atan2(east, north)))
  // asin first, then clamp: the round trip of pitch -1 / -89 must not drift out
  // of the contract range on floating-point noise.
  const pitchDeg = clamp(toDegrees(Math.asin(clamp(up, -1, 1))), MIN_PITCH_DEG, MAX_PITCH_DEG)
  const fov = camera.frustum?.fov
  const hasFov = isFiniteNumber(fov) && fov > 0
  const fovDeg = hasFov ? toDegrees(fov) : DEFAULT_FOV_DEG
  // `fovDeg` keeps Cesium's raw angle for back-compat; this is the vertical one.
  const fovVerticalDeg = hasFov
    ? toDegrees(verticalFovRadians(fov, camera.frustum?.aspectRatio))
    : DEFAULT_FOV_DEG

  return Object.freeze({
    headingDeg,
    pitchDeg,
    rangeM: Math.max(1, range),
    targetOffsetEnu: Object.freeze([target.x, target.y, target.z]),
    fovDeg,
    fovVerticalDeg,
  })
}

/**
 * Merge a partial pose onto the current one, honouring the rotate/zoom/target
 * switches independently. Only finite values are copied (`rangeM`/`fovDeg`/
 * `fovVerticalDeg` must also be positive) and nothing is mutated; returns a new
 * frozen pose. `fovVerticalDeg` rides the zoom switch with `fovDeg`; a patch that
 * carries only `fovDeg` cannot know the aspect ratio, so the vertical value
 * falls back to that same angle instead of keeping a stale pair.
 */
export function mergeCameraPose(
  currentPose,
  posePatch,
  { syncRotate = true, syncZoom = true, syncTarget = true } = {},
) {
  const base = currentPose && typeof currentPose === 'object' ? currentPose : null
  const patch = posePatch && typeof posePatch === 'object' ? posePatch : {}
  const offset = isTriple(base?.targetOffsetEnu) ? base.targetOffsetEnu : DEFAULT_CAMERA_POSE.targetOffsetEnu
  const baseFovDeg = isFiniteNumber(base?.fovDeg) && base.fovDeg > 0 ? base.fovDeg : DEFAULT_CAMERA_POSE.fovDeg
  const next = {
    headingDeg: isFiniteNumber(base?.headingDeg) ? base.headingDeg : DEFAULT_CAMERA_POSE.headingDeg,
    pitchDeg: isFiniteNumber(base?.pitchDeg) ? base.pitchDeg : DEFAULT_CAMERA_POSE.pitchDeg,
    rangeM: isFiniteNumber(base?.rangeM) && base.rangeM > 0 ? base.rangeM : DEFAULT_CAMERA_POSE.rangeM,
    fovDeg: baseFovDeg,
    fovVerticalDeg: isFiniteNumber(base?.fovVerticalDeg) && base.fovVerticalDeg > 0
      ? base.fovVerticalDeg
      : baseFovDeg,
    targetOffsetEnu: [offset[0], offset[1], offset[2]],
  }

  if (syncRotate) {
    if (isFiniteNumber(patch.headingDeg)) next.headingDeg = patch.headingDeg
    if (isFiniteNumber(patch.pitchDeg)) next.pitchDeg = patch.pitchDeg
  }
  if (syncZoom) {
    if (isFiniteNumber(patch.rangeM) && patch.rangeM > 0) next.rangeM = patch.rangeM
    if (isFiniteNumber(patch.fovDeg) && patch.fovDeg > 0) next.fovDeg = patch.fovDeg
    if (isFiniteNumber(patch.fovVerticalDeg) && patch.fovVerticalDeg > 0) {
      next.fovVerticalDeg = patch.fovVerticalDeg
    } else if (isFiniteNumber(patch.fovDeg) && patch.fovDeg > 0) {
      next.fovVerticalDeg = patch.fovDeg
    }
  }
  if (syncTarget && isTriple(patch.targetOffsetEnu)) {
    next.targetOffsetEnu = [patch.targetOffsetEnu[0], patch.targetOffsetEnu[1], patch.targetOffsetEnu[2]]
  }

  return Object.freeze({ ...next, targetOffsetEnu: Object.freeze([...next.targetOffsetEnu]) })
}

/**
 * Drive the camera to `targetPose` (offset in the anchor's ENU frame) and read it
 * back, or null on unusable arguments. The camera is locked to the target frame
 * only for the lookAtTransform call and released immediately afterwards — a
 * leftover lock would make every later camera gesture orbit that target.
 * Only heading/pitch/range drive the camera: Cesium's HeadingPitchRange carries
 * no field of view, so neither fov field is written here.
 */
export function applyCameraPose(Cesium, viewer, anchorWgs84, targetPose) {
  const camera = viewer?.camera
  if (!Cesium || !camera || typeof camera.lookAtTransform !== 'function') return null
  if (typeof Cesium.HeadingPitchRange !== 'function' || !targetPose || typeof targetPose !== 'object') return null
  const { headingDeg, pitchDeg, rangeM } = targetPose
  if (!isFiniteNumber(headingDeg) || !isFiniteNumber(pitchDeg) || !isFiniteNumber(rangeM)) return null
  if (!isTriple(targetPose.targetOffsetEnu)) return null
  const frame = buildEnuFrame(Cesium, anchorWgs84)
  if (!frame) return null

  const [east, north, up] = targetPose.targetOffsetEnu
  const targetWorld = Cesium.Matrix4.multiplyByPoint(frame.enuToEcef, new Cesium.Cartesian3(east, north, up), new Cesium.Cartesian3())
  const targetFrame = Cesium.Transforms.eastNorthUpToFixedFrame(targetWorld)
  if (!targetFrame) return null

  const hpr = new Cesium.HeadingPitchRange(
    toRadians(normalizeHeading(headingDeg)),
    toRadians(clamp(pitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG)),
    Math.max(1, rangeM),
  )
  camera.lookAtTransform(targetFrame, hpr)
  camera.lookAtTransform(Cesium.Matrix4.IDENTITY)

  return readCameraPose(Cesium, viewer, anchorWgs84)
}

const MIN_HEIGHT_M = -1000
const MAX_HEIGHT_M = 40_000_000
const MIN_FOV_DEG = 5
const MAX_FOV_DEG = 175

const cleanZero = (value) => (Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value)
const roundTo = (value, decimals) => {
  const factor = 10 ** decimals
  return cleanZero(Math.round(value * factor) / factor)
}

function normalizePoseHeading(deg) {
  const wrapped = ((deg % 360) + 360) % 360
  return roundTo(wrapped === 360 ? 0 : wrapped, 4)
}

function normalizeRoll(deg) {
  let wrapped = ((deg + 180) % 360 + 360) % 360 - 180
  if (wrapped <= -180) wrapped += 360
  return roundTo(wrapped, 4)
}

function cesiumToDegrees(Cesium, radians) {
  if (!isFiniteNumber(radians)) return null
  if (typeof Cesium?.Math?.toDegrees === 'function') return Cesium.Math.toDegrees(radians)
  return radians * RAD_TO_DEG
}

function cesiumToRadians(Cesium, degrees) {
  if (typeof Cesium?.Math?.toRadians === 'function') return Cesium.Math.toRadians(degrees)
  return degrees * DEG_TO_RAD
}

/**
 * Capture the exact current camera pose from a Cesium Viewer.
 * Returns null if the viewer/camera is not ready.
 */
export function captureCameraPose(viewer, Cesium) {
  const camera = viewer?.camera
  if (!camera) return null
  let carto = null
  try {
    const pos = camera.positionWC ?? camera.position
    if (pos && typeof Cesium?.Cartographic?.fromCartesian === 'function') {
      carto = Cesium.Cartographic.fromCartesian(pos)
    }
    if (!carto && camera.positionCartographic) {
      carto = camera.positionCartographic
    }
  } catch {
    return null
  }
  const lonDeg = cesiumToDegrees(Cesium, carto?.longitude)
  const latDeg = cesiumToDegrees(Cesium, carto?.latitude)
  const height = isFiniteNumber(carto?.height) ? carto.height : null
  if (lonDeg === null || latDeg === null || height === null) return null

  const headingDeg = cesiumToDegrees(Cesium, camera.heading ?? 0) ?? 0
  const pitchDeg = cesiumToDegrees(Cesium, camera.pitch ?? -Math.PI / 4) ?? -45
  const rollDeg = cesiumToDegrees(Cesium, camera.roll ?? 0) ?? 0

  const frustum = camera.frustum ?? {}
  const orthoWidth = isFiniteNumber(frustum.width) && frustum.width > 0 ? frustum.width : null
  const rawFovDeg = orthoWidth === null ? cesiumToDegrees(Cesium, frustum.fov) : null
  const fov = rawFovDeg !== null && rawFovDeg >= MIN_FOV_DEG && rawFovDeg <= MAX_FOV_DEG ? roundTo(rawFovDeg, 4) : null

  const pose = {
    version: 1,
    lon: roundTo(lonDeg, 7),
    lat: roundTo(latDeg, 7),
    height: roundTo(height, 3),
    heading: normalizePoseHeading(headingDeg),
    pitch: roundTo(Math.max(-90, Math.min(90, pitchDeg)), 4),
    roll: normalizeRoll(rollDeg),
    fov,
    projection: orthoWidth !== null ? 'orthographic' : 'perspective',
  }
  if (orthoWidth !== null) pose.orthoWidth = roundTo(orthoWidth, 3)
  return pose
}

/**
 * Validate and normalize a pose object.
 * Accepts direct poses `{ lon, lat, height, ... }` or envelopes `{ camera }` / `{ view }`
 * so users can paste directly from `experiment_meta.json` or scene snapshots.
 */
export function normalizeCameraPose(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const src =
    raw.camera && typeof raw.camera === 'object' && !Array.isArray(raw.camera)
      ? raw.camera
      : raw.view && typeof raw.view === 'object' && !Array.isArray(raw.view)
        ? raw.view
        : raw

  const lon = Number(src.lon)
  const lat = Number(src.lat)
  const height = Number(src.height)
  if (!isFiniteNumber(lon) || !isFiniteNumber(lat) || !isFiniteNumber(height)) return null
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null
  if (height < MIN_HEIGHT_M || height > MAX_HEIGHT_M) return null

  const rawHeading = src.heading === undefined || src.heading === null ? 0 : Number(src.heading)
  const rawPitch = src.pitch === undefined || src.pitch === null ? -45 : Number(src.pitch)
  const rawRoll = src.roll === undefined || src.roll === null ? 0 : Number(src.roll)
  if (!isFiniteNumber(rawHeading) || !isFiniteNumber(rawPitch) || !isFiniteNumber(rawRoll)) return null
  if (rawPitch < -90 || rawPitch > 90) return null

  let fov = null
  if (src.fov !== undefined && src.fov !== null && src.fov !== '') {
    const parsedFov = Number(src.fov)
    if (!isFiniteNumber(parsedFov) || parsedFov < MIN_FOV_DEG || parsedFov > MAX_FOV_DEG) return null
    fov = roundTo(parsedFov, 4)
  }

  const isOrtho = src.projection === 'orthographic'
  let orthoWidth = null
  if (isOrtho && src.orthoWidth !== undefined && src.orthoWidth !== null) {
    const parsedWidth = Number(src.orthoWidth)
    if (!isFiniteNumber(parsedWidth) || parsedWidth <= 0) return null
    orthoWidth = roundTo(parsedWidth, 3)
  }

  const pose = {
    version: 1,
    lon: roundTo(lon, 7),
    lat: roundTo(lat, 7),
    height: roundTo(height, 3),
    heading: normalizePoseHeading(rawHeading),
    pitch: roundTo(rawPitch, 4),
    roll: normalizeRoll(rawRoll),
    fov,
    projection: isOrtho && orthoWidth !== null ? 'orthographic' : 'perspective',
  }
  if (orthoWidth !== null) pose.orthoWidth = orthoWidth
  return pose
}

/** Parse a pasted JSON string into a validated camera pose. */
export function parseCameraPoseJson(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, reason: 'empty', pose: null }
  }
  let parsed
  try {
    parsed = JSON.parse(text.trim())
  } catch {
    return { ok: false, reason: 'invalid_json', pose: null }
  }
  const pose = normalizeCameraPose(parsed)
  if (!pose) return { ok: false, reason: 'invalid_pose', pose: null }
  return { ok: true, pose }
}

/** Format a validated pose as indented reproducible JSON. */
export function serializeCameraPose(rawPose) {
  const pose = normalizeCameraPose(rawPose)
  if (!pose) return ''
  return JSON.stringify(pose, null, 2)
}

/**
 * Snap the camera instantaneously (`setView`, zero flight easing drift) to a pose.
 * Restores heading, pitch, roll, and perspective FOV (or orthographic width).
 */
export function applyCameraPoseInstant(viewer, Cesium, rawPose) {
  const pose = normalizeCameraPose(rawPose)
  if (!pose) return { ok: false, reason: 'invalid_pose', pose: null }
  if (!viewer?.camera || typeof viewer.camera.setView !== 'function' || typeof Cesium?.Cartesian3?.fromDegrees !== 'function') {
    return { ok: false, reason: 'unavailable', pose: null }
  }
  try {
    viewer.camera.cancelFlight?.()
    if (Cesium.Matrix4?.IDENTITY && typeof viewer.camera.lookAtTransform === 'function') {
      viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
    }
    const frustum = viewer.camera.frustum
    if (pose.projection === 'perspective' && pose.fov !== null && frustum && 'fov' in frustum) {
      frustum.fov = cesiumToRadians(Cesium, pose.fov)
    } else if (pose.projection === 'orthographic' && isFiniteNumber(pose.orthoWidth) && frustum && 'width' in frustum) {
      frustum.width = pose.orthoWidth
    }
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(pose.lon, pose.lat, pose.height),
      orientation: {
        heading: cesiumToRadians(Cesium, pose.heading),
        pitch: cesiumToRadians(Cesium, pose.pitch),
        roll: cesiumToRadians(Cesium, pose.roll),
      },
    })
    viewer.scene?.requestRender?.()
    return { ok: true, pose }
  } catch {
    return { ok: false, reason: 'unavailable', pose: null }
  }
}
