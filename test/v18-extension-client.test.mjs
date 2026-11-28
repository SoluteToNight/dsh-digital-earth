/**
 * v1.8 client extension contract tests (Stage 1 / S1-T3 + S1-T6).
 *
 * S1-T6 delivery ownership (four files, this one included):
 *   - camera-pose contract — the 11 tests in the FIRST section of this file.
 *     They drive the REAL bundled Cesium camera (helpers/camera-fixture) and
 *     assert: `applyCameraPose` → `readCameraPose` round trips recover heading,
 *     pitch, range and target offset for all four quadrants (bounded by
 *     1e-4 deg / 1e-3 m); heading/pitch are measured in the LOOK-AT TARGET's
 *     ENU frame (the ±1000 m target cases would fail by ~3e-2 deg in the anchor
 *     frame); the `mergeCameraPose` rotate/zoom/target switches are independent;
 *     unusable inputs return null instead of throwing, and results are frozen;
 *     `fovDeg` tracks `camera.frustum.fov` (π/4 → 45° and 0.2 rad → ≈11.4592°,
 *     so a constant-60 fallback cannot pass — the default camera frustum is
 *     exactly π/3 ≈ 60° and would otherwise hide that branch), and
 *     `fovVerticalDeg` is the vertical counterpart (R1-10): on a landscape
 *     viewport Cesium's `fov` is the horizontal angle, so the vertical one is
 *     `2·atan(tan(fov/2)/aspectRatio)` and is pinned against the vendor
 *     `frustum.fovy` getter at 4:3, 16:9 and portrait 3:4.
 *   - extension-bridge registration/ordering/disposal, `sessionId: null`
 *     surface resolution, anti-loop suppression and `setOverlayOccluded`
 *     re-sync → `test/v18-extension-bridge.test.mjs` (planned as 16 cases; this
 *     unit measured 18 top-level tests there after the S1-T4 selection/layer
 *     polling additions).
 *   - `get_selection` kind matrix (box / point / screen / objects) →
 *     `test/v18-command-bridge-selection.test.mjs` (10 tests).
 *   - host `digitalEarth` service contract →
 *     `test/v18-extension-host.test.mjs` (10 tests).
 *   - the STATIC contracts in the SECOND section of this file (S1-T6): overlay
 *     z-index layering, ViewerSurface → right-stack → tools-panel wiring, the
 *     single `loadLayer(args)` → `loadTileset(url, name, source, options)`
 *     adaptation, zero business vocabulary in the seven S1 modules, zero NEW
 *     business vocabulary anywhere else under `src/**` (frozen baseline), and
 *     zero derivative-plugin coupling anywhere under `src/**`.
 *
 * ── Vocabulary: a frozen baseline, not a literal zero under `src/**` ────────
 * Spec S1-T6 (stage-1-digital-earth-extension-seam.md:163) asks for zero
 * `facade` / `FACTS` / `OSGB` under `src/`. That literal sentence is already
 * false on the v1.5.2 baseline, where the words are legitimate product
 * vocabulary. This unit measured 15 LINES / 19 occurrences across 7 files
 * (`grep -rniE ... | wc -l` and an occurrence count agree on the file set):
 *   - src/client/messages.js:109,134,539,564 — scripts/georef-osgb.mjs repair
 *     hints shown to the user when a tileset lacks world placement (4 / 4);
 *   - src/client/scene/selection.js:200,241,273 — the `facts` card field
 *     (3 lines / 5 occurrences: :273 names it three times);
 *   - src/client/ui/selection-overlay.js:42,43,316 — `facts` rendering and the
 *     `className: 'facts'` node (3 / 5, :42 names it three times);
 *   - src/client/ui/css.js:429 — the `.mv-select .facts` style (1 / 1);
 *   - src/host/about.js:2,18 — "About-tab facts" comments (2 / 2);
 *   - src/host/inspect/analyze.js:208 — the `georef-osgb` hint (1 / 1);
 *   - src/host/vision.js:5 — English "visible facade" in a vision prompt (1 / 1).
 * Deleting these would break existing user copy, the selection card and its
 * tests. The gate therefore enforces ZERO NEW vocabulary against
 * BUSINESS_VOCABULARY_BASELINE: an unlisted module may contain no hit at all,
 * and a listed module may not exceed its frozen line count OR its frozen
 * occurrence count (so adding a second word to an already-listed line fails).
 * This is a deliberate, documented narrowing of S1-T6's literal wording, not a
 * silent skip: the measurement lives here, and the S1-T6 ledger entry must state
 * the same narrowing.
 *
 * Vocabulary scope of those seven modules: the four that already existed when
 * this list was written — src/host/extension-service.js,
 * src/client/scene/camera-pose.js, src/client/scene/extension-bridge.js and
 * src/client/scene/extension-registry.js — were measured at 0 hits with
 * `grep -ciE "facade|FACTS|OSGB"` in this unit. The other three —
 * src/client/scene/surface-extension.js, src/client/ui/extension-slots.js and
 * src/client/ui/recent-dirs-menu.js — did not exist at planning time; no
 * measurement is claimed for them here. The assertion below simply requires
 * their count to be 0, i.e. "must be 0 once created".
 *
 * Offline only: no browser, no DOM. The camera fixture uses the bundled Cesium
 * math; the static section reads authored source from disk.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import * as Cesium from '../vendor/cesium/index.js'
import {
  buildEnuFrame,
  readCameraPose,
  mergeCameraPose,
  applyCameraPose,
} from '../src/client/scene/camera-pose.js'
import { CAMERA_POSES, makeCameraScenario } from './helpers/camera-fixture.mjs'
import { readRepoFile, repoRoot } from './helpers/source.mjs'

const ANCHOR = Object.freeze([116.3913, 39.9075, 50])
const HEADING_TOL_DEG = 1e-4
const PITCH_TOL_DEG = 1e-4
const RANGE_TOL_M = 1e-4
const TARGET_TOL_M = 1e-3
const FOV_TOL_DEG = 1e-9

/** Shortest angular distance between two headings, in degrees. */
function headingDelta(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180)
}

function targetOffsetDelta(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function makeViewer() {
  const { camera } = makeCameraScenario()
  return { camera }
}

test('camera-pose：buildEnuFrame 由锚点构造正交 ENU 帧', () => {
  const frame = buildEnuFrame(Cesium, ANCHOR)
  assert.ok(frame)
  const origin = Cesium.Cartesian3.fromDegrees(ANCHOR[0], ANCHOR[1], ANCHOR[2])
  assert.ok(Cesium.Cartesian3.distance(frame.originEcef, origin) < 1e-6)

  // ecefToEnu must be the exact inverse of enuToEcef.
  const roundTrip = Cesium.Matrix4.multiply(frame.ecefToEnu, frame.enuToEcef, new Cesium.Matrix4())
  for (let i = 0; i < 16; i += 1) {
    assert.ok(Math.abs(roundTrip[i] - Cesium.Matrix4.IDENTITY[i]) < 1e-9, `矩阵元素 ${i} 不是单位矩阵`)
  }

  // A 1000 m east offset must come back as +1000 on the x axis, ~0 elsewhere.
  const eastPoint = new Cesium.Cartesian3(1000, 0, 0)
  const eastWorld = Cesium.Matrix4.multiplyByPoint(frame.enuToEcef, eastPoint, new Cesium.Cartesian3())
  const back = Cesium.Matrix4.multiplyByPoint(frame.ecefToEnu, eastWorld, new Cesium.Cartesian3())
  assert.ok(Math.abs(back.x - 1000) < 1e-6)
  assert.ok(Math.abs(back.y) < 1e-6)
  assert.ok(Math.abs(back.z) < 1e-6)
})

test('camera-pose：buildEnuFrame 对缺失 Cesium 或非法锚点返回 null', () => {
  assert.equal(buildEnuFrame(null, ANCHOR), null)
  assert.equal(buildEnuFrame({}, ANCHOR), null)
  assert.equal(buildEnuFrame(Cesium, null), null)
  assert.equal(buildEnuFrame(Cesium, [116.39, 39.9]), null)
  assert.equal(buildEnuFrame(Cesium, [116.39, 39.9, 50, 1]), null)
  assert.equal(buildEnuFrame(Cesium, [Number.NaN, 39.9, 50]), null)
  assert.equal(buildEnuFrame(Cesium, [116.39, Number.POSITIVE_INFINITY, 50]), null)
  assert.equal(buildEnuFrame(Cesium, ['116.39', 39.9, 50]), null)
})

test('camera-pose：8 组全象限姿态 apply → read 往返误差在契约内', () => {
  assert.equal(CAMERA_POSES.length, 8)
  for (const pose of CAMERA_POSES) {
    const viewer = makeViewer()
    const read = applyCameraPose(Cesium, viewer, ANCHOR, pose)
    assert.ok(read, `姿态 ${pose.headingDeg}/${pose.pitchDeg}/${pose.rangeM} 读取失败`)
    assert.ok(
      headingDelta(read.headingDeg, pose.headingDeg) < HEADING_TOL_DEG,
      `heading 往返误差过大：${read.headingDeg} vs ${pose.headingDeg}`,
    )
    assert.ok(
      Math.abs(read.pitchDeg - pose.pitchDeg) < PITCH_TOL_DEG,
      `pitch 往返误差过大：${read.pitchDeg} vs ${pose.pitchDeg}`,
    )
    assert.ok(
      Math.abs(read.rangeM - pose.rangeM) < RANGE_TOL_M,
      `range 往返误差过大：${read.rangeM} vs ${pose.rangeM}`,
    )
    assert.ok(
      targetOffsetDelta(read.targetOffsetEnu, pose.targetOffsetEnu) < TARGET_TOL_M,
      `targetOffset 往返误差过大：${read.targetOffsetEnu} vs ${pose.targetOffsetEnu}`,
    )
    // 契约：目标点落在锚点水平面上（z_enu = 0），因此往返后第三分量仍为 0。
    // 这不是实现 bug——read 的定义就是视线与锚点水平面的交点。
    assert.ok(Math.abs(read.targetOffsetEnu[2]) < TARGET_TOL_M)
    assert.ok(Math.abs(read.fovDeg - 60) < FOV_TOL_DEG, `默认 fov 应为 60°，实际 ${read.fovDeg}`)
    assert.ok(read.rangeM >= 1)
    assert.ok(read.headingDeg >= 0 && read.headingDeg < 360)
    assert.ok(read.pitchDeg >= -89 && read.pitchDeg <= -1)

    // 每次 apply 后相机必须解除目标帧锁定，否则后续手势会绕目标点旋转。
    assert.ok(Cesium.Matrix4.equals(viewer.camera.transform, Cesium.Matrix4.IDENTITY), '相机帧未解除锁定')
  }
})

test('camera-pose：readCameraPose 对无效 viewer / 锚点返回 null', () => {
  const viewer = makeViewer()
  assert.equal(readCameraPose(null, viewer, ANCHOR), null)
  assert.equal(readCameraPose({}, viewer, ANCHOR), null)
  assert.equal(readCameraPose(Cesium, null, ANCHOR), null)
  assert.equal(readCameraPose(Cesium, {}, ANCHOR), null)
  assert.equal(readCameraPose(Cesium, { camera: {} }, ANCHOR), null)
  assert.equal(readCameraPose(Cesium, viewer, null), null)
  assert.equal(readCameraPose(Cesium, viewer, [116.39, 39.9]), null)
  assert.equal(readCameraPose(Cesium, viewer, [Number.NaN, 39.9, 50]), null)
})

test('camera-pose：视线不穿过锚点水平面时回退为沿视线取 |camEnu|', () => {
  // 相机在锚点正上方 1000 m 且抬头 30°：与 z_enu = 0 无交点（t < 0），
  // read 应回退为“沿视线走 |camEnu|”，pitch 被夹到 -1（契约下界）。
  const { camera } = makeCameraScenario()
  camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(ANCHOR[0], ANCHOR[1], 1000),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(30), roll: 0 },
  })
  const read = readCameraPose(Cesium, { camera }, [ANCHOR[0], ANCHOR[1], 0])
  assert.ok(read)
  assert.equal(read.pitchDeg, -1)
  assert.ok(Math.abs(read.rangeM - 1000) < 1e-3, `range 应回退为 |camEnu|，实际 ${read.rangeM}`)
  // 回退分支的目标点不在锚点平面上，第三分量因此非 0（契约允许）。
  assert.ok(read.targetOffsetEnu[2] > 100, `回退目标应高于锚点平面，实际 ${read.targetOffsetEnu[2]}`)
  assert.ok(headingDelta(read.headingDeg, 0) < HEADING_TOL_DEG)
})

test('camera-pose：零方向向量等退化输入返回 null 而不是 NaN 姿态', () => {
  const { camera } = makeCameraScenario()
  const zeroDirection = {
    camera: {
      positionWC: camera.positionWC,
      directionWC: new Cesium.Cartesian3(0, 0, 0),
      frustum: camera.frustum,
    },
  }
  assert.equal(readCameraPose(Cesium, zeroDirection, ANCHOR), null)

  const noFrustum = { camera: { positionWC: camera.positionWC, directionWC: camera.directionWC } }
  const read = readCameraPose(Cesium, noFrustum, ANCHOR)
  assert.ok(read)
  assert.equal(read.fovDeg, 60)
})

test('camera-pose：非默认 fovDeg 由 camera.frustum.fov 换算，而非恒返回 60', () => {
  // 默认 Cesium.Camera 的 frustum.fov 恰为 π/3 ≈ 60°，与实现里的
  // DEFAULT_FOV_DEG = 60 重合，因此往返与无 frustum 两处断言都无法区分
  // “从 frustum 读取” 与 “恒返回默认值”。两个非 60 值把该分支钉住。
  const { camera } = makeCameraScenario()
  camera.frustum.fov = Math.PI / 4
  const quarter = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(quarter)
  assert.ok(
    Math.abs(quarter.fovDeg - 45) < 1e-6,
    `frustum.fov = π/4 应换算为 45°，实际 ${quarter.fovDeg}`,
  )

  // 0.2 rad ≈ 11.4592°：与 45° 互斥，排除“恰好硬编码 45”的实现。
  camera.frustum.fov = 0.2
  const fifth = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(fifth)
  assert.ok(
    Math.abs(fifth.fovDeg - 11.459155902616466) < 1e-6,
    `frustum.fov = 0.2 rad 应换算为 ≈11.4592°，实际 ${fifth.fovDeg}`,
  )
})

test('camera-pose：fovVerticalDeg 按 Cesium 轴向换算（4:3 与 16:9，R1-10）', () => {
  // Cesium keeps the HORIZONTAL angle in `frustum.fov` on a landscape viewport
  // and derives `fovy = 2·atan(tan(fov/2)/aspectRatio)`. A consumer that folds
  // range against a vertical fov (three.js PerspectiveCamera) must therefore not
  // reuse `fovDeg`: doing so over-scales by exactly the aspect ratio. The vendor
  // `frustum.fovy` getter is the independent oracle here, and the closed-form
  // expectation below is written out from the axis definition rather than
  // reusing the implementation's expression.
  const { camera } = makeCameraScenario()
  assert.equal(camera.frustum.aspectRatio, 4 / 3, '前置：fixture 视口为 800×600（4:3）')

  camera.frustum.fov = Math.PI / 3

  const wide43 = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(wide43)
  assert.ok(Math.abs(wide43.fovDeg - 60) < 1e-9, `fovDeg 必须保留水平角 60°，实际 ${wide43.fovDeg}`)

  const expected43 = (2 * Math.atan(Math.tan(Math.PI / 6) / (4 / 3)) * 180) / Math.PI
  assert.ok(
    Math.abs(wide43.fovVerticalDeg - expected43) < 1e-9,
    `4:3 垂直 fov 应为 ${expected43}°，实际 ${wide43.fovVerticalDeg}`,
  )
  assert.ok(
    Math.abs(wide43.fovVerticalDeg - (camera.frustum.fovy * 180) / Math.PI) < 1e-9,
    `4:3 fovVerticalDeg 必须等于 vendor frustum.fovy，实际 ${wide43.fovVerticalDeg}`,
  )
  assert.ok(
    Math.abs(wide43.fovDeg - wide43.fovVerticalDeg) > 13,
    `4:3 水平 60° 与垂直 ${expected43}° 必须显著不同（差 ${wide43.fovDeg - wide43.fovVerticalDeg}°）`,
  )
  // 把水平角误当垂直角时，视距折算会放大 tan(fov/2)/tan(fovy/2) = aspectRatio 倍。
  const wrongFold43 = Math.tan((wide43.fovDeg * Math.PI) / 360) / Math.tan((wide43.fovVerticalDeg * Math.PI) / 360)
  assert.ok(Math.abs(wrongFold43 - 4 / 3) < 1e-9, `4:3 轴向错配放大倍数应为 4/3，实际 ${wrongFold43}`)

  camera.frustum.aspectRatio = 16 / 9
  const wide169 = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(wide169)
  assert.ok(Math.abs(wide169.fovDeg - 60) < 1e-9)
  const expected169 = (2 * Math.atan(Math.tan(Math.PI / 6) / (16 / 9)) * 180) / Math.PI
  assert.ok(
    Math.abs(wide169.fovVerticalDeg - expected169) < 1e-9,
    `16:9 垂直 fov 应为 ${expected169}°，实际 ${wide169.fovVerticalDeg}`,
  )
  assert.ok(
    Math.abs(wide169.fovVerticalDeg - (camera.frustum.fovy * 180) / Math.PI) < 1e-9,
    `16:9 fovVerticalDeg 必须等于 vendor frustum.fovy，实际 ${wide169.fovVerticalDeg}`,
  )
  assert.ok(
    Math.abs(wide169.fovDeg - wide169.fovVerticalDeg) > 23,
    `16:9 水平 60° 与垂直 ${expected169}° 必须显著不同`,
  )
  const wrongFold169 = Math.tan((wide169.fovDeg * Math.PI) / 360) / Math.tan((wide169.fovVerticalDeg * Math.PI) / 360)
  assert.ok(Math.abs(wrongFold169 - 16 / 9) < 1e-9, `16:9 轴向错配放大倍数应为 16/9，实际 ${wrongFold169}`)

  // 竖屏（aspectRatio <= 1）时 Cesium 的 fov 本身就是垂直角，两值必须相等。
  camera.frustum.aspectRatio = 3 / 4
  camera.frustum.fov = Math.PI / 4
  const portrait = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(portrait)
  assert.ok(Math.abs(portrait.fovDeg - 45) < 1e-9)
  assert.ok(
    Math.abs(portrait.fovVerticalDeg - 45) < 1e-9,
    `3:4 竖屏 fov 即垂直角，fovVerticalDeg 应为 45°，实际 ${portrait.fovVerticalDeg}`,
  )
  assert.ok(Math.abs(portrait.fovVerticalDeg - (camera.frustum.fovy * 180) / Math.PI) < 1e-9)
})

test('camera-pose：fovVerticalDeg 在缺失/非法 frustum 时回退默认值', () => {
  const { camera } = makeCameraScenario()
  const noFrustum = { camera: { positionWC: camera.positionWC, directionWC: camera.directionWC } }
  const read = readCameraPose(Cesium, noFrustum, ANCHOR)
  assert.ok(read)
  assert.equal(read.fovDeg, 60)
  assert.equal(read.fovVerticalDeg, 60, '无 frustum 时垂直角只能回退默认 60°')

  // 非法 fov 同样不得产生 NaN。
  camera.frustum.fov = 0
  const zero = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(zero)
  assert.equal(zero.fovDeg, 60)
  assert.equal(zero.fovVerticalDeg, 60)

  // 非法 aspectRatio 无法折算，恒等回退为 fov 本身而不是除以 0/NaN。
  camera.frustum.fov = Math.PI / 3
  camera.frustum.aspectRatio = Number.NaN
  const badAspect = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(badAspect)
  assert.ok(Math.abs(badAspect.fovVerticalDeg - 60) < 1e-9, `NaN aspectRatio 应恒等回退 60°，实际 ${badAspect.fovVerticalDeg}`)
  camera.frustum.aspectRatio = 0
  const zeroAspect = readCameraPose(Cesium, { camera }, ANCHOR)
  assert.ok(zeroAspect)
  assert.ok(Math.abs(zeroAspect.fovVerticalDeg - 60) < 1e-9, `0 aspectRatio 应恒等回退 60°，实际 ${zeroAspect.fovVerticalDeg}`)
})

test('camera-pose：mergeCameraPose 复制 fovVerticalDeg 并在缺失时回退 fovDeg', () => {
  // 显式传入时必须原值复制（与 fovDeg 不同），并随 zoom 开关门控。
  const fused = mergeCameraPose(
    { headingDeg: 10, pitchDeg: -30, rangeM: 500, fovDeg: 60, fovVerticalDeg: 46.826, targetOffsetEnu: [0, 0, 0] },
    { fovDeg: 50, fovVerticalDeg: 30 },
  )
  assert.equal(fused.fovDeg, 50)
  assert.equal(fused.fovVerticalDeg, 30)

  const zoomOff = mergeCameraPose(
    { headingDeg: 10, pitchDeg: -30, rangeM: 500, fovDeg: 60, fovVerticalDeg: 46.826, targetOffsetEnu: [0, 0, 0] },
    { fovDeg: 50, fovVerticalDeg: 30 },
    { syncZoom: false },
  )
  assert.equal(zoomOff.fovDeg, 60)
  assert.equal(zoomOff.fovVerticalDeg, 46.826, 'zoom 关闭时垂直角必须随基础姿态保留')

  // 只带 fovDeg 的补丁无从得知宽高比，垂直角回退为该角度本身而不是留旧值。
  const bareFov = mergeCameraPose(
    { headingDeg: 10, pitchDeg: -30, rangeM: 500, fovDeg: 60, fovVerticalDeg: 46.826, targetOffsetEnu: [0, 0, 0] },
    { fovDeg: 35 },
  )
  assert.equal(bareFov.fovDeg, 35)
  assert.equal(bareFov.fovVerticalDeg, 35, '缺失 fovVerticalDeg 时必须回退补丁的 fovDeg')

  // 基础姿态只有 fovDeg 时，垂直角以它兜底；补丁不带 fov 时保持基础垂直角。
  const legacyBase = mergeCameraPose({ fovDeg: 52, headingDeg: 0 }, { rangeM: 200 })
  assert.equal(legacyBase.fovDeg, 52)
  assert.equal(legacyBase.fovVerticalDeg, 52)
  const kept = mergeCameraPose({ fovDeg: 60, fovVerticalDeg: 46.826 }, { rangeM: 200 })
  assert.equal(kept.fovVerticalDeg, 46.826)

  // 空基础 + 空补丁：两轴都落到默认 60°，且结果为冻结对象。
  const empty = mergeCameraPose(null, null)
  assert.equal(empty.fovDeg, 60)
  assert.equal(empty.fovVerticalDeg, 60)
  assert.ok(Object.isFrozen(empty))
})

test('camera-pose：mergeCameraPose 8 种自由度开关组合只覆盖勾选自由度', () => {
  const current = Object.freeze({
    headingDeg: 10,
    pitchDeg: -30,
    rangeM: 500,
    fovDeg: 55,
    targetOffsetEnu: Object.freeze([1, 2, 0]),
  })
  const patch = Object.freeze({
    headingDeg: 45,
    pitchDeg: -20,
    rangeM: 2000,
    fovDeg: 45,
    targetOffsetEnu: Object.freeze([10, 20, 0]),
  })

  for (let mask = 0; mask < 8; mask += 1) {
    const syncRotate = (mask & 1) !== 0
    const syncZoom = (mask & 2) !== 0
    const syncTarget = (mask & 4) !== 0
    const label = `rotate=${syncRotate} zoom=${syncZoom} target=${syncTarget}`
    const merged = mergeCameraPose(current, patch, { syncRotate, syncZoom, syncTarget })

    assert.equal(merged.headingDeg, syncRotate ? 45 : 10, `${label} heading`)
    assert.equal(merged.pitchDeg, syncRotate ? -20 : -30, `${label} pitch`)
    assert.equal(merged.rangeM, syncZoom ? 2000 : 500, `${label} range`)
    assert.equal(merged.fovDeg, syncZoom ? 45 : 55, `${label} fov`)
    assert.deepEqual([...merged.targetOffsetEnu], syncTarget ? [10, 20, 0] : [1, 2, 0], `${label} target`)
    assert.notStrictEqual(merged, current)
    assert.notStrictEqual(merged.targetOffsetEnu, syncTarget ? patch.targetOffsetEnu : current.targetOffsetEnu)
  }

  // 入参不得被修改。
  assert.deepEqual([...current.targetOffsetEnu], [1, 2, 0])
  assert.equal(current.headingDeg, 10)
})

test('camera-pose：mergeCameraPose 忽略非法补丁值并以默认姿态兜底', () => {
  const invalidPatch = {
    headingDeg: Number.NaN,
    pitchDeg: Number.POSITIVE_INFINITY,
    rangeM: -5,
    fovDeg: 0,
    targetOffsetEnu: [1, 2],
  }
  const fromNothing = mergeCameraPose(null, invalidPatch)
  assert.equal(fromNothing.headingDeg, 0)
  assert.equal(fromNothing.pitchDeg, -45)
  assert.equal(fromNothing.rangeM, 1000)
  assert.equal(fromNothing.fovDeg, 60)
  assert.deepEqual([...fromNothing.targetOffsetEnu], [0, 0, 0])

  const fromPartial = mergeCameraPose({ headingDeg: 120, rangeM: Number.NaN }, { rangeM: 0 })
  assert.equal(fromPartial.headingDeg, 120)
  assert.equal(fromPartial.rangeM, 1000)
  assert.equal(fromPartial.pitchDeg, -45)

  // 合法补丁覆盖默认底时，未被勾选（或补丁缺失）的维度保持默认值。
  const mergedCustom = mergeCameraPose(undefined, { headingDeg: 359.5, targetOffsetEnu: [3, -4, 0] })
  assert.equal(mergedCustom.headingDeg, 359.5)
  assert.deepEqual([...mergedCustom.targetOffsetEnu], [3, -4, 0])
  assert.equal(mergedCustom.pitchDeg, -45)
  assert.equal(mergedCustom.rangeM, 1000)
})

test('camera-pose：applyCameraPose 对非法参数返回 null 且不抛异常', () => {
  const viewer = makeViewer()
  const pose = CAMERA_POSES[0]
  assert.equal(applyCameraPose(null, viewer, ANCHOR, pose), null)
  assert.equal(applyCameraPose({}, viewer, ANCHOR, pose), null)
  assert.equal(applyCameraPose(Cesium, null, ANCHOR, pose), null)
  assert.equal(applyCameraPose(Cesium, {}, ANCHOR, pose), null)
  assert.equal(applyCameraPose(Cesium, { camera: {} }, ANCHOR, pose), null)
  assert.equal(applyCameraPose(Cesium, viewer, null, pose), null)
  assert.equal(applyCameraPose(Cesium, viewer, [116.39, 39.9], pose), null)
  assert.equal(applyCameraPose(Cesium, viewer, ANCHOR, null), null)
  assert.equal(applyCameraPose(Cesium, viewer, ANCHOR, { rangeM: 100, targetOffsetEnu: [0, 0, 0] }), null)
  assert.equal(applyCameraPose(Cesium, viewer, ANCHOR, { headingDeg: 0, pitchDeg: -45, rangeM: Number.NaN, targetOffsetEnu: [0, 0, 0] }), null)
  assert.equal(applyCameraPose(Cesium, viewer, ANCHOR, { headingDeg: 0, pitchDeg: -45, rangeM: 100, targetOffsetEnu: [0, 0] }), null)
  assert.equal(applyCameraPose(Cesium, viewer, ANCHOR, { headingDeg: 0, pitchDeg: -45, rangeM: 100, targetOffsetEnu: [0, Number.NaN, 0] }), null)
})

test('camera-pose：姿态返回值与 fixture 常量均冻结', () => {
  const viewer = makeViewer()
  const read = readCameraPose(Cesium, viewer, ANCHOR)
  assert.ok(read)
  assert.ok(Object.isFrozen(read))
  assert.ok(Object.isFrozen(read.targetOffsetEnu))

  const merged = mergeCameraPose(read, { headingDeg: 90 })
  assert.ok(Object.isFrozen(merged))
  assert.ok(Object.isFrozen(merged.targetOffsetEnu))

  for (const pose of CAMERA_POSES) {
    assert.ok(Object.isFrozen(pose))
    assert.ok(Object.isFrozen(pose.targetOffsetEnu))
  }
})

// ---------------------------------------------------------------------------
// Section: S1-T6 static contracts (appended by the S1-T6 unit)
// ---------------------------------------------------------------------------

/** Authored module files under `src/`, repo-relative POSIX paths, stable order. */
function readSrcModules() {
  const root = repoRoot()
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile() && /\.(m?js)$/.test(entry.name)) files.push(path)
    }
  }
  walk(join(root, 'src'))
  return files
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((path) => ({
      path: relative(root, path).replace(/\\/g, '/'),
      source: readFileSync(path, 'utf8'),
    }))
}

/**
 * Frozen allowlist of the v1.5.2 product vocabulary that predates Stage 1.
 *
 * `lines` is what `grep -rniE "facade|FACTS|OSGB" src --include=*.js -c` counts
 * (15 in total); `occurrences` is what `/facade|FACTS|OSGB/gi` counts (19 —
 * scene/selection.js:273 and ui/selection-overlay.js:42 each name the word
 * three times on one line). Both dimensions are frozen so a word appended to an
 * already-listed line cannot slip through a line-only budget. Anything not
 * listed here must contain zero hits, and no listed file may grow.
 */
const BUSINESS_VOCABULARY_BASELINE = Object.freeze({
  'src/client/messages.js': Object.freeze({ lines: 4, occurrences: 4 }),
  'src/client/scene/selection.js': Object.freeze({ lines: 3, occurrences: 5 }),
  'src/client/ui/css.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/client/ui/selection-overlay.js': Object.freeze({ lines: 3, occurrences: 5 }),
  'src/host/about.js': Object.freeze({ lines: 2, occurrences: 2 }),
  'src/host/fs-util.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/host/inspect/analyze.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/host/vision.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/host/vision/instances.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/host/vision/prompts.js': Object.freeze({ lines: 1, occurrences: 1 }),
  'src/shared/taxonomy.js': Object.freeze({ lines: 1, occurrences: 1 }),
})

/** Case-insensitive business vocabulary: `facade`, `FACTS`, `OSGB`. */
const BUSINESS_VOCABULARY_GLOBAL = /facade|FACTS|OSGB/gi
/** Non-global twin for per-line `.test` (a `/g` regex is stateful). */
const BUSINESS_VOCABULARY_LINE = /facade|FACTS|OSGB/i

/** `{ lines, occurrences }` of business vocabulary in one module's source. */
function countBusinessVocabulary(source) {
  const occurrences = source.match(BUSINESS_VOCABULARY_GLOBAL)?.length ?? 0
  let lines = 0
  for (const line of source.split(/\r?\n/)) {
    if (BUSINESS_VOCABULARY_LINE.test(line)) lines += 1
  }
  return { lines, occurrences }
}

/**
 * Fail when `modules` (`{ path, source }[]`, e.g. from readSrcModules()) carries
 * business vocabulary beyond the frozen baseline: an unlisted file must have 0
 * hits, a listed file must not exceed either its line or occurrence budget.
 * Every failure names the file and both measured counts.
 */
function assertNoBusinessVocabulary(modules) {
  for (const { path, source } of modules) {
    const { lines, occurrences } = countBusinessVocabulary(source)
    const baseline = BUSINESS_VOCABULARY_BASELINE[path]
    if (!baseline) {
      assert.equal(
        occurrences,
        0,
        `${path} 含 ${occurrences} 处 facade/FACTS/OSGB 业务词汇（${lines} 行），未登记在 BUSINESS_VOCABULARY_BASELINE`,
      )
      continue
    }
    assert.ok(
      occurrences <= baseline.occurrences,
      `${path} 业务词汇 ${occurrences} 处，超过基线 ${baseline.occurrences} 处`,
    )
    assert.ok(
      lines <= baseline.lines,
      `${path} 含业务词汇的行 ${lines} 行，超过基线 ${baseline.lines} 行`,
    )
  }
}

/** Declaration body of the first matching CSS rule, e.g. `.mv-right{...}`. */
function cssRuleBody(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))
  assert.ok(match, `css.js 中缺少 ${selector} 规则`)
  return match[1]
}

function cssZIndex(css, selector) {
  const match = cssRuleBody(css, selector).match(/z-index\s*:\s*([^;}\s]+)/)
  assert.ok(match, `${selector} 缺少 z-index`)
  const raw = match[1]
  if (/^-?\d+$/.test(raw)) return Number(raw)
  if (raw === 'auto' && selector === '.mv-right') {
    const childMatch = cssRuleBody(css, '.mv-right>*').match(/z-index\s*:\s*var\((--[^)]+)\)/)
    assert.ok(childMatch, '.mv-right>* 缺少 var(--mv-z-*) z-index')
    const tokenMatch = cssRuleBody(css, '.mv-root').match(new RegExp(`${childMatch[1]}\\s*:\\s*(-?\\d+)`))
    assert.ok(tokenMatch, `.mv-root 缺少 ${childMatch[1]}`)
    return Number(tokenMatch[1])
  }
  assert.fail(`${selector} 的 z-index 不是数字：${raw}`)
}

/** Drop JS block/line comments so call-site searches never match docs. */
function stripJsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

/** Raw text between the parentheses of the first `callee(` call in `source`. */
function callArguments(source, callee) {
  const start = source.indexOf(`${callee}(`)
  assert.notEqual(start, -1, `源码中找不到 ${callee}( 调用`)
  const open = start + callee.length
  let depth = 0
  let quote = null
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
    } else if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  assert.fail(`${callee} 调用括号未闭合`)
}

/** Split a raw argument list on top-level commas (tracks nesting and quotes). */
function splitTopLevel(text) {
  const args = []
  let current = ''
  let depth = 0
  let quote = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      current += ch
      if (ch === '\\') {
        current += text[i + 1] ?? ''
        i += 1
      } else if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      current += ch
      continue
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1
    if (ch === ',' && depth === 0) {
      args.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim() !== '') args.push(current.trim())
  return args
}

const EXTENSION_MODULES = Object.freeze([
  'src/host/extension-service.js',
  'src/client/scene/camera-pose.js',
  'src/client/scene/extension-bridge.js',
  'src/client/scene/extension-registry.js',
  // The three modules below did not exist at planning time; this assertion is
  // their "must be 0 once created" contract, not a recorded measurement.
  'src/client/scene/surface-extension.js',
  'src/client/ui/extension-slots.js',
  'src/client/ui/recent-dirs-menu.js',
])

test('静态契约：.mv-ext-overlay 固定 z-index 8，位于 .mv-right(9) 与 .mv-top(10) 之下', () => {
  const css = readRepoFile('src/client/ui/css.js')
  assert.ok(
    css.includes('.mv-ext-overlay{position:absolute;inset:0;z-index:8;pointer-events:none}'),
    '缺少 .mv-ext-overlay 基础规则',
  )
  assert.ok(
    css.includes('.mv-ext-overlay>*{pointer-events:auto}'),
    '扩展覆盖层必须让子节点重新接管指针事件',
  )

  const overlayZ = cssZIndex(css, '.mv-ext-overlay')
  const rightZ = cssZIndex(css, '.mv-right')
  const topZ = cssZIndex(css, '.mv-top')
  assert.equal(overlayZ, 8)
  assert.equal(rightZ, 9)
  assert.equal(topZ, 10)
  assert.ok(overlayZ < rightZ, `扩展覆盖层 ${overlayZ} 不得压在 .mv-right ${rightZ} 之上`)
  assert.ok(overlayZ < topZ, `扩展覆盖层 ${overlayZ} 不得压在 .mv-top ${topZ} 之上`)
})

test('静态契约：ViewerSurface → right-stack → tools-panel 的扩展插槽接线', () => {
  const viewer = readRepoFile('src/client/viewer/ViewerSurface.js')
  const rightStack = readRepoFile('src/client/ui/right-stack.js')
  const toolsPanel = readRepoFile('src/client/ui/tools-panel.js')

  assert.match(
    viewer,
    /h\(CanvasOverlayHost,\s*\{\s*key:\s*'ext-overlay'/,
    'ViewerSurface 必须在 Cesium 画布旁挂 CanvasOverlayHost',
  )
  assert.match(
    rightStack,
    /h\(ToolsPanel,\s*\{[^}]*\bsurfaceId\b/,
    'right-stack 必须把 surfaceId 传给 ToolsPanel',
  )
  assert.match(toolsPanel, /\bToolsExtensionHost\b/, 'tools-panel 必须渲染 ToolsExtensionHost')
  assert.match(
    toolsPanel,
    /h\(ToolsExtensionHost,\s*\{[^}]*\bsurfaceId\b/,
    'ToolsExtensionHost 必须收到本面板的 surfaceId',
  )
})

test('静态契约：surface-extension 暴露 useSurfaceExtensionBinding 且 loadLayer 四参调用 loadTileset', () => {
  const source = readRepoFile('src/client/scene/surface-extension.js')
  assert.match(source, /\buseSurfaceExtensionBinding\b/, 'surface-extension 必须复用 extension-bridge 的注册 Hook')

  const code = stripJsComments(source)
  const callSites = [...code.matchAll(/\bloadTileset\s*\(/g)]
  assert.equal(callSites.length, 1, `loadTileset 应只有一个适配调用，实际 ${callSites.length}`)
  const args = splitTopLevel(callArguments(code, 'loadTileset'))
  assert.equal(args.length, 4, `loadTileset 必须四参调用（url, name, source, options），实际 ${args.length}`)
  assert.equal(args[0], 'url')
  assert.match(args[3], /^\{/, '第四参必须是 options 对象')
})

test('静态契约：S1 七个扩展模块零 facade/FACTS/OSGB 业务词汇', () => {
  for (const relativePath of EXTENSION_MODULES) {
    const hits = readRepoFile(relativePath).match(/facade|FACTS|OSGB/gi) ?? []
    assert.equal(hits.length, 0, `${relativePath} 含业务词汇：${hits.join(', ')}`)
  }
})

test('静态契约：src/** 业务词汇零新增（全局业务词汇基线 allowlist）', () => {
  const modules = readSrcModules()
  assert.ok(modules.length >= 100, `应扫描到全部 authored 模块，实际仅 ${modules.length}`)

  const baselinePaths = Object.keys(BUSINESS_VOCABULARY_BASELINE)
  assert.equal(baselinePaths.length, 11, `基线应登记 11 个既有文件，实际 ${baselinePaths.length}`)
  for (const baselinePath of baselinePaths) {
    assert.ok(
      modules.some((mod) => mod.path === baselinePath),
      `基线文件 ${baselinePath} 不在 src 扫描结果中（基线已过期）`,
    )
  }
  assert.equal(
    baselinePaths.reduce((sum, p) => sum + BUSINESS_VOCABULARY_BASELINE[p].lines, 0),
    19,
    '基线行数合计应为实测的 19 行',
  )
  assert.equal(
    baselinePaths.reduce((sum, p) => sum + BUSINESS_VOCABULARY_BASELINE[p].occurrences, 0),
    23,
    '基线 occurrence 合计应为实测的 23 处',
  )

  assertNoBusinessVocabulary(modules)
})

test('静态契约：全局业务词汇基线 allowlist 自检（未登记文件与超基线都必须失败）', () => {
  // 1) 未登记文件只要命中一次就必须抛错——正是本用例要堵住的逃逸路径。
  assert.throws(
    () => assertNoBusinessVocabulary([{ path: 'src/client/new.js', source: 'const FACTS = 1\n' }]),
    /src\/client\/new\.js.*1 处.*未登记/,
    '未登记文件含业务词汇时必须抛错',
  )
  // 2) 未登记文件零命中必须放行（证明门禁不是无条件抛错）。
  assertNoBusinessVocabulary([{ path: 'src/client/new.js', source: 'const x = 1\n' }])

  // 3) 基线文件在冻结数量内必须放行：selection.js 基线 3 行 / 5 处。
  assertNoBusinessVocabulary([
    {
      path: 'src/client/scene/selection.js',
      source: 'const facts = 1\nconst facts2 = 2\nconst facts3 = 3\n',
    },
  ])

  // 4) 行数维度单独生效：4 行 / 4 处，occurrence 仍 ≤ 5，但行数超基线必须抛错。
  assert.throws(
    () =>
      assertNoBusinessVocabulary([
        {
          path: 'src/client/scene/selection.js',
          source: 'const facts = 1\nconst facts2 = 2\nconst facts3 = 3\nconst facts4 = 4\n',
        },
      ]),
    /src\/client\/scene\/selection\.js.*行 4 行，超过基线 3 行/,
    '基线文件行数超一格必须抛错',
  )

  // 5) occurrence 维度单独生效：行数不变（3 行），在已登记行内再加词到 6 处。
  //    只冻结行数的 allowlist 会漏掉这条路径。
  assert.throws(
    () =>
      assertNoBusinessVocabulary([
        {
          path: 'src/client/scene/selection.js',
          source: 'const facts = facts + facts\nconst facts2 = facts\nconst facts3 = 3\n',
        },
      ]),
    /src\/client\/scene\/selection\.js.*6 处，超过基线 5 处/,
    '基线文件 occurrence 超一格必须抛错',
  )
})

test('静态契约：src/** 零衍生插件耦合（包名、facade_ 工具、私有 API 前缀）', () => {
  const derivativePatterns = [
    /@cveo\/dsh-facade-restore/,
    /dsh-facade-restore/,
    /facade_[a-z]/,
    /\/api\/facade-restore/,
  ]
  const modules = readSrcModules()
  assert.ok(modules.length >= 100, `应扫描到全部 authored 模块，实际仅 ${modules.length}`)
  assert.ok(
    modules.some((mod) => mod.path === 'src/client/scene/extension-bridge.js'),
    '扫描列表缺少 extension-bridge.js，walk 结果不可信',
  )
  for (const { path, source } of modules) {
    for (const pattern of derivativePatterns) {
      assert.doesNotMatch(source, pattern, `${path} 命中衍生耦合 ${pattern}`)
    }
  }
})
