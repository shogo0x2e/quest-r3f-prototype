import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Vector3 } from 'three'
import { ALIGNED_SCENE_OFFSET, computeTwoPointAlignment } from '../src/xr/calibration'

function closeTo(actual: Vector3, expected: Vector3) {
  assert.ok(actual.distanceTo(expected) <= 1e-6, `${actual.toArray()} differs from ${expected.toArray()}`)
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
