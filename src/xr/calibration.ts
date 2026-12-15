import type { Position } from '../net/protocol'

export interface Point3 {
  x: number
  y: number
  z: number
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
