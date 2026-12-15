import { yawToQuaternion, type TwoPointAlignment } from './calibration'

export const COLOCATION_ANCHOR_STORAGE_KEY = 'quest-r3f-v2-colocation-anchor-v1'

export type AlignmentPersistenceMode = 'memory' | 'session' | 'persistent'

export interface SavedAnchorRecord {
  handle: string
  baselineMeters: number
}

/**
 * Local WebXR Persistent Anchor extension interfaces covering both
 * `ReadonlySet<string>` (Meta Quest Browser / spec) and `readonly string[]`
 * (`@types/webxr` / iwer) without conflicting with `@types/webxr`.
 */
export interface PersistentAnchorCapableSession {
  readonly persistentAnchors?: ReadonlySet<string> | readonly string[]
  restorePersistentAnchor?: (handle: string) => Promise<XRAnchor>
  deletePersistentAnchor?: (handle: string) => Promise<void>
}

export interface PersistentAnchorCapableAnchor {
  readonly anchorSpace: XRSpace
  delete?: () => void
  requestPersistentHandle?: () => Promise<string>
}

export interface AnchorCapableFrame {
  createAnchor?: (pose: XRRigidTransform, space: XRSpace) => Promise<XRAnchor>
  getPose: XRFrame['getPose']
}

const sessionRestorePromises = new WeakMap<
  XRSession,
  { handle: string; promise: Promise<XRAnchor> }
>()

export function loadSavedAnchor(): SavedAnchorRecord | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(COLOCATION_ANCHOR_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedAnchorRecord> | null
    if (
      !parsed ||
      typeof parsed.handle !== 'string' ||
      parsed.handle.length === 0 ||
      typeof parsed.baselineMeters !== 'number' ||
      !Number.isFinite(parsed.baselineMeters) ||
      parsed.baselineMeters < 0.05
    ) {
      return null
    }
    return {
      handle: parsed.handle,
      baselineMeters: parsed.baselineMeters,
    }
  } catch {
    return null
  }
}

export function savePersistedAnchor(record: SavedAnchorRecord): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      COLOCATION_ANCHOR_STORAGE_KEY,
      JSON.stringify(record),
    )
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearPersistedAnchor(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(COLOCATION_ANCHOR_STORAGE_KEY)
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks `session.persistentAnchors` when exposed by the browser.
 * Returns `null` if the browser does not expose `persistentAnchors`.
 */
export function hasKnownPersistentAnchor(
  session: XRSession,
  handle: string,
): boolean | null {
  const known = (session as unknown as PersistentAnchorCapableSession)
    .persistentAnchors
  if (known == null) return null
  if (Array.isArray(known)) return known.includes(handle)
  if (typeof (known as ReadonlySet<string>).has === 'function') {
    return (known as ReadonlySet<string>).has(handle)
  }
  return null
}

export function isInvalidAnchorError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'NotFoundError' || error.name === 'InvalidStateError'
  }
  if (error instanceof Error) {
    return /not\s*found|invalid|unknown|expired/i.test(error.message)
  }
  return false
}

export async function createFrameAnchor(
  frame: XRFrame,
  alignment: TwoPointAlignment,
  referenceSpace: XRReferenceSpace,
): Promise<XRAnchor | null> {
  const anchorFrame = frame as unknown as AnchorCapableFrame
  if (
    typeof anchorFrame.createAnchor !== 'function' ||
    typeof XRRigidTransform === 'undefined'
  ) {
    return null
  }

  const [ox, oy, oz] = alignment.origin
  const [qx, qy, qz, qw] = yawToQuaternion(alignment.yaw)
  const rigidTransform = new XRRigidTransform(
    { x: ox, y: oy, z: oz, w: 1 },
    { x: qx, y: qy, z: qz, w: qw },
  )

  try {
    // Must invoke createAnchor synchronously before awaiting so XRFrame stays active.
    const anchorPromise = anchorFrame.createAnchor(rigidTransform, referenceSpace)
    return await anchorPromise
  } catch {
    return null
  }
}

export async function requestAnchorHandle(
  anchor: XRAnchor,
): Promise<string | null> {
  const capable = anchor as unknown as PersistentAnchorCapableAnchor
  if (typeof capable.requestPersistentHandle !== 'function') {
    return null
  }
  try {
    const handle = await capable.requestPersistentHandle()
    return typeof handle === 'string' && handle.length > 0 ? handle : null
  } catch {
    return null
  }
}

/**
 * Deduplicates `session.restorePersistentAnchor(handle)` per `XRSession` so
 * React 19 StrictMode double-mounts never trigger concurrent duplicate restores.
 */
export function getOrStartSessionRestore(
  session: XRSession,
  handle: string,
): Promise<XRAnchor> {
  const existing = sessionRestorePromises.get(session)
  if (existing && existing.handle === handle) {
    return existing.promise
  }

  const capable = session as unknown as PersistentAnchorCapableSession
  if (typeof capable.restorePersistentAnchor !== 'function') {
    return Promise.reject(
      new Error('restorePersistentAnchor is not supported by this XRSession'),
    )
  }

  const promise = capable.restorePersistentAnchor(handle)
  sessionRestorePromises.set(session, { handle, promise })
  return promise
}

export async function deleteSessionPersistentAnchor(
  session: XRSession | undefined,
  handle: string | null | undefined,
): Promise<void> {
  if (!session || !handle) return
  const capable = session as unknown as PersistentAnchorCapableSession
  if (typeof capable.deletePersistentAnchor !== 'function') return
  try {
    await capable.deletePersistentAnchor(handle)
  } catch {
    // Ignore NotFound/InvalidState errors if already deleted or session ended
  }
}

export function safeDeleteAnchor(anchor: XRAnchor | null | undefined): void {
  if (!anchor) return
  try {
    ;(anchor as unknown as PersistentAnchorCapableAnchor).delete?.()
  } catch {
    // Ignore errors when anchor is already deleted or session ended
  }
}
