/**
 * test/helpers/camera-fixture.mjs — shared offline Cesium camera scenario.
 *
 * Used by the v1.8 camera-pose unit tests (S1-T3) and reused by the client
 * extension contract tests (S1-T6) so both exercise the same camera object.
 *
 * A REAL `Cesium.Camera` is constructed (not a hand-written stub) because
 * `lookAtTransform` is what moves `positionWC` / `directionWC`; a stub would let
 * a broken pose implementation pass. The fake `scene` only carries the handful of
 * fields the bundled Camera constructor touches, which is enough on Node.
 */
import * as Cesium from '../../vendor/cesium/index.js'

/**
 * Eight full-quadrant poses for the apply → read round trip.
 *
 * `targetOffsetEnu[2]` is always 0: the read contract defines the target as the
 * intersection of the view ray with the anchor's horizontal plane, so a pose
 * whose target sits off that plane is not a lossless round-trip case (that
 * non-planar situation is covered separately as the fallback branch).
 */
export const CAMERA_POSES = Object.freeze([
  { headingDeg: 0, pitchDeg: -45, rangeM: 1000, targetOffsetEnu: [0, 0, 0] },
  { headingDeg: 30, pitchDeg: -10, rangeM: 250, targetOffsetEnu: [1000, 0, 0] },
  { headingDeg: 90, pitchDeg: -35, rangeM: 12000, targetOffsetEnu: [-1000, 1000, 0] },
  { headingDeg: 135, pitchDeg: -60, rangeM: 1, targetOffsetEnu: [0, -1000, 0] },
  { headingDeg: 180, pitchDeg: -75, rangeM: 5000, targetOffsetEnu: [-1000, -1000, 0] },
  { headingDeg: 225, pitchDeg: -1, rangeM: 3000, targetOffsetEnu: [1000, -1000, 0] },
  { headingDeg: 270, pitchDeg: -89, rangeM: 750, targetOffsetEnu: [0, 1000, 0] },
  { headingDeg: 315, pitchDeg: -45, rangeM: 42, targetOffsetEnu: [-250, 500, 0] },
].map((pose) => Object.freeze({ ...pose, targetOffsetEnu: Object.freeze(pose.targetOffsetEnu) })))

function eventStub() {
  return { addEventListener() {}, removeEventListener() {} }
}

/**
 * Build `{ Cesium, camera, scene }` with a real `Cesium.Camera` in SCENE3D.
 * `scene.camera` is left null on purpose: nothing under test reads it, and the
 * pose maths must work from `viewer.camera` alone.
 */
export function makeCameraScenario() {
  const canvas = {
    clientWidth: 800,
    clientHeight: 600,
    width: 800,
    height: 600,
    addEventListener() {},
    removeEventListener() {},
  }
  const scene = {
    canvas,
    drawingBufferWidth: 800,
    drawingBufferHeight: 600,
    mapProjection: new Cesium.GeographicProjection(Cesium.Ellipsoid.WGS84),
    globe: { ellipsoid: Cesium.Ellipsoid.WGS84 },
    screenSpaceCameraController: {},
    preRender: eventStub(),
    postRender: eventStub(),
    morphComplete: eventStub(),
    camera: null,
    mode: Cesium.SceneMode.SCENE3D,
    pixelRatio: 1,
    frameState: {},
  }
  const camera = new Cesium.Camera(scene)
  return { Cesium, camera, scene }
}
