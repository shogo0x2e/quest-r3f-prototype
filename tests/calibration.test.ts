import assert from 'node:assert/strict'
import test from 'node:test'
import { Euler, Group, Quaternion, Vector3 } from 'three'
import {
  ALIGNED_SCENE_OFFSET,
  computeTwoPointAlignment,
  extractAlignmentFromAnchorPose,
  yawToQuaternion,
} from '../src/xr/calibration'

function closeTo(actual: Vector3, expected: Vector3) {
  assert.ok(actual.distanceTo(expected) <= 1e-6, `${actual.toArray()} differs from ${expected.toArray()}`)
}

function wrapAngleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

function calibrationRoot(p1: Vector3, p2: Vector3) {
  const result = computeTwoPointAlignment(p1, p2)
  assert.ok(result.ok)
  const root = new Group()
  root.position.fromArray(result.origin)
  root.rotation.y = result.yaw
  return { root, result }
}

test('rejects horizontal baselines shorter than 5 cm regardless of point height', () => {
  assert.deepEqual(
    computeTwoPointAlignment({ x: 0, y: 0, z: 0 }, { x: 0.03, y: 1, z: 0.039 }),
    { ok: false, reason: 'too_close' },
  )
  assert.ok(computeTwoPointAlignment({ x: 0, y: 0, z: 0 }, { x: 0.05, y: 0, z: 0 }).ok)
})

test('maps local +X toward P2 and keeps the baseline at P1 height', () => {
  const p1 = new Vector3(0.4, 0.8, -0.2)
  const p2 = new Vector3(0.1, 1.0, -0.7)
  const { root, result } = calibrationRoot(p1, p2)
  closeTo(root.localToWorld(new Vector3()), p1)
  closeTo(root.localToWorld(new Vector3(result.baselineMeters, 0, 0)), new Vector3(p2.x, p1.y, p2.z))
  closeTo(root.localToWorld(new Vector3(0, 1, 0)), p1.clone().add(new Vector3(0, 1, 0)))
})

test('different headset reference spaces map shared SceneRoot points to the same physical coordinates', () => {
  const p1 = new Vector3(1.2, 0.85, -0.4)
  const p2 = new Vector3(1.56, 0.89, -0.88)
  const trackers = [new Group(), new Group()]
  trackers[0].position.set(0.75, 0.2, -1.3)
  trackers[0].rotation.y = -0.7
  trackers[1].position.set(-2.1, -0.4, 0.3)
  trackers[1].rotation.y = 2.4

  const scenes = trackers.map((tracker) => {
    const { root } = calibrationRoot(tracker.worldToLocal(p1.clone()), tracker.worldToLocal(p2.clone()))
    const scene = new Group()
    scene.position.fromArray(ALIGNED_SCENE_OFFSET)
    tracker.add(root)
    root.add(scene)
    return scene
  })
  const { root: physicalRoot } = calibrationRoot(p1, p2)
  const offset = new Vector3().fromArray(ALIGNED_SCENE_OFFSET)
  for (const point of [new Vector3(), new Vector3(0.22, 1.1, -0.5), new Vector3(-0.3, 1.2, 0.7)]) {
    const expected = physicalRoot.localToWorld(point.clone().add(offset))
    for (const scene of scenes) closeTo(scene.localToWorld(point.clone()), expected)
  }
})

test('round-trips yaw -> yawToQuaternion -> extractAlignmentFromAnchorPose across [-PI, PI]', () => {
  const position = { x: 0.42, y: 0.88, z: -1.15 }
  const baselineMeters = 0.64
  const angles = [
    -Math.PI,
    -2.75,
    -Math.PI / 2,
    -0.42,
    -1e-6,
    0,
    1e-6,
    0.42,
    Math.PI / 2,
    2.75,
    Math.PI,
  ]

  for (const yaw of angles) {
    const [x, y, z, w] = yawToQuaternion(yaw)
    // Verify quaternion matches Three.js Y-axis rotation
    const threeQuat = new Quaternion().setFromEuler(new Euler(0, yaw, 0))
    assert.ok(
      Math.abs(x * threeQuat.x + y * threeQuat.y + z * threeQuat.z + w * threeQuat.w) > 1 - 1e-12,
      `yawToQuaternion(${yaw}) mismatches Three.js Euler Y rotation`,
    )

    const extracted = extractAlignmentFromAnchorPose(position, { x, y, z, w }, baselineMeters)
    assert.equal(extracted.ok, true)
    assert.deepEqual(extracted.origin, [position.x, position.y, position.z])
    assert.equal(extracted.baselineMeters, baselineMeters)
    assert.ok(
      Math.abs(wrapAngleDiff(extracted.yaw, yaw)) <= 1e-12,
      `round-trip yaw mismatch for ${yaw}: got ${extracted.yaw}`,
    )
  }
})

test('extractAlignmentFromAnchorPose preserves horizontal yaw under small roll/pitch tilt', () => {
  const position = { x: -0.3, y: 0.75, z: 0.9 }
  const baselineMeters = 0.5
  const yaws = [-Math.PI, -2.1, -Math.PI / 2, -0.35, 0, 0.6, Math.PI / 2, 2.4, Math.PI - 1e-4]
  const tilts: Array<[number, number]> = [
    [0.04, -0.03],
    [-0.05, 0.05],
    [0.08, 0.0],
    [0.0, -0.08],
  ]

  for (const yaw of yaws) {
    for (const [pitch, roll] of tilts) {
      // Apply small SLAM roll/pitch tilt around world-leveled yaw
      const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))
      const extracted = extractAlignmentFromAnchorPose(position, q, baselineMeters)
      assert.ok(Number.isFinite(extracted.yaw), `yaw became non-finite for yaw=${yaw}, pitch=${pitch}, roll=${roll}`)
      assert.ok(
        Math.abs(wrapAngleDiff(extracted.yaw, yaw)) < 0.01,
        `tilt distorted yaw too much for yaw=${yaw}, pitch=${pitch}, roll=${roll}: got ${extracted.yaw}`,
      )
    }
  }

  // Unnormalized and degenerate quaternions remain finite and valid
  const unnormalized = extractAlignmentFromAnchorPose(
    position,
    { x: 0, y: 2 * Math.sin(0.5), z: 0, w: 2 * Math.cos(0.5) },
    baselineMeters,
  )
  assert.ok(Math.abs(wrapAngleDiff(unnormalized.yaw, 1.0)) <= 1e-12)

  const zeroQuat = extractAlignmentFromAnchorPose(position, { x: 0, y: 0, z: 0, w: 0 }, baselineMeters)
  assert.equal(zeroQuat.yaw, 0)
  assert.ok(Number.isFinite(zeroQuat.yaw))
})
