import type { Position } from '../net/protocol'

export interface Point3 {
  x: number
  y: number
  z: number
}

export interface QuaternionLike {
  x: number
  y: number
  z: number
  w: number
}

export const ALIGNED_SCENE_OFFSET: Position = [0.25, -0.95, 0.20]

export interface TwoPointAlignment {
  ok: true
  origin: Position
  yaw: number
  baselineMeters: number
}

export function computeTwoPointAlignment(
  p1: Point3,
  p2: Point3,
): TwoPointAlignment | { ok: false; reason: 'too_close' } {
  const dx = p2.x - p1.x
  const dz = p2.z - p1.z
  const baselineMeters = Math.hypot(dx, dz)
  if (baselineMeters < 0.05) return { ok: false, reason: 'too_close' }
  return {
    ok: true,
    origin: [p1.x, p1.y, p1.z],
    yaw: Math.atan2(-dz, dx),
    baselineMeters,
  }
}

/**
 * Converts a gravity-leveled horizontal yaw (radians around +Y) into a
 * `[x, y, z, w]` unit quaternion matching `Object3D.rotation.y = yaw`.
 */
export function yawToQuaternion(yaw: number): [number, number, number, number] {
  const halfYaw = yaw * 0.5
  return [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)]
}

/**
 * Extracts gravity-leveled horizontal yaw from an anchor orientation by rotating
 * local `+X` `(1, 0, 0)` and projecting onto the XZ plane (`atan2(-rx_z, rx_x)`).
 * Gimbal-lock-free and immune to small SLAM roll/pitch tilt.
 */
export function extractYawFromOrientation(orientation: QuaternionLike): number {
  const len = Math.hypot(orientation.x, orientation.y, orientation.z, orientation.w)
  if (!Number.isFinite(len) || len <= 1e-8) return 0

  const invLen = 1 / len
  const nx = orientation.x * invLen
  const ny = orientation.y * invLen
  const nz = orientation.z * invLen
  const nw = orientation.w * invLen

  const rxX = 1 - 2 * (ny * ny + nz * nz)
  const rxZ = 2 * (nx * nz - nw * ny)
  if (Math.hypot(rxX, rxZ) <= 1e-8) return 0

  return Math.atan2(-rxZ, rxX)
}

/**
 * Extracts a horizontal `TwoPointAlignment` from a tracked WebXR `XRAnchor` pose.
 */
export function extractAlignmentFromAnchorPose(
  position: Point3,
  orientation: QuaternionLike,
  baselineMeters: number,
): TwoPointAlignment {
  return {
    ok: true,
    origin: [position.x, position.y, position.z],
    yaw: extractYawFromOrientation(orientation),
    baselineMeters,
  }
}
