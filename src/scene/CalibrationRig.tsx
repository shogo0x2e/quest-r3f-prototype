import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import type { Group } from 'three'
import type { Position } from '../net/protocol'
import { playCalibrationSound, primeAudio } from '../utils/sound'
import {
  ALIGNED_SCENE_OFFSET,
  computeTwoPointAlignment,
  extractYawFromOrientation,
  type Point3,
  type TwoPointAlignment,
} from '../xr/calibration'
import { getInputPose } from '../xr/inputPose'
import {
  clearPersistedAnchor,
  createFrameAnchor,
  deleteSessionPersistentAnchor,
  getOrStartSessionRestore,
  hasKnownPersistentAnchor,
  isInvalidAnchorError,
  loadSavedAnchor,
  requestAnchorHandle,
  safeDeleteAnchor,
  savePersistedAnchor,
  type AlignmentPersistenceMode,
  type PersistentAnchorCapableSession,
} from '../xr/persistentAnchor'

type Capture = {
  session: XRSession | undefined
  readyAt: number
  p1?: Point3
  tooClose?: boolean
}

type SavedAlignment = {
  session: XRSession | undefined
  alignment: TwoPointAlignment
  persistence: AlignmentPersistenceMode
}

type ActiveAnchor = {
  anchor: XRAnchor
  session: XRSession
  baselineMeters: number
}

type PendingAnchorJob = {
  session: XRSession
  alignment: TwoPointAlignment
  generation: number
}

const ZERO: Position = [0, 0, 0]
const DESKTOP_PLANE: Position = [0, 0.85, -1.3]

export function useCalibration() {
  const session = useXR((state) => state.session)
  const xr = useThree((state) => state.gl.xr)
  const sessionRef = useRef<XRSession | undefined>(session)
  const activeSource = useRef<XRInputSource | null>(null)
  const captureRef = useRef<Capture | null>(null)
  const activeAnchorRef = useRef<ActiveAnchor | null>(null)
  const pendingAnchorRef = useRef<PendingAnchorJob | null>(null)
  const persistedHandleRef = useRef<string | null>(null)
  const anchorGenRef = useRef(0)
  const latestAlignmentRef = useRef<TwoPointAlignment | null>(null)

  const [capture, setCapture] = useState<Capture | null>(null)
  const [saved, setSaved] = useState<SavedAlignment | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const current = capture?.session === session ? capture : null
  const alignment = saved && saved.session === session ? saved.alignment : undefined
  const persistence = saved && saved.session === session ? saved.persistence : 'memory'

  function updateCapture(next: Capture | null) {
    captureRef.current = next
    setCapture(next)
  }

  function toggle() {
    primeAudio()
    setErrorMessage(null)
    if (captureRef.current?.session === session && captureRef.current != null) {
      updateCapture(null)
    } else {
      activeSource.current = null
      updateCapture({ session, readyAt: performance.now() + 500 })
    }
  }

  function reset() {
    anchorGenRef.current += 1
    pendingAnchorRef.current = null

    const prevActive = activeAnchorRef.current
    activeAnchorRef.current = null
    safeDeleteAnchor(prevActive?.anchor)

    const handleToDelete =
      persistedHandleRef.current ?? loadSavedAnchor()?.handle
    persistedHandleRef.current = null
    clearPersistedAnchor()
    void deleteSessionPersistentAnchor(sessionRef.current, handleToDelete)

    latestAlignmentRef.current = null
    setErrorMessage(null)
    updateCapture(null)
    setSaved(null)
  }

  function pick(point: Point3) {
    const draft = captureRef.current
    if (!draft || draft.session !== session || performance.now() < draft.readyAt) return
    if (!draft.p1) {
      updateCapture({
        ...draft,
        p1: { x: point.x, y: point.y, z: point.z },
        tooClose: false,
      })
      playCalibrationSound('p1')
      return
    }

    const result = computeTwoPointAlignment(draft.p1, point)
    if (!result.ok) {
      updateCapture({ ...draft, tooClose: true })
      playCalibrationSound('error')
      return
    }

    anchorGenRef.current += 1
    const generation = anchorGenRef.current

    // Detach any prior anchor immediately so useFrame does not pull CalibrationRoot back.
    const prevActive = activeAnchorRef.current
    activeAnchorRef.current = null
    safeDeleteAnchor(prevActive?.anchor)

    if (session) {
      const prevHandle =
        persistedHandleRef.current ?? loadSavedAnchor()?.handle
      persistedHandleRef.current = null
      clearPersistedAnchor()
      if (prevHandle) {
        void deleteSessionPersistentAnchor(session, prevHandle)
      }
      pendingAnchorRef.current = { session, alignment: result, generation }
    } else {
      pendingAnchorRef.current = null
    }

    latestAlignmentRef.current = {
      ok: true,
      origin: [...result.origin],
      yaw: result.yaw,
      baselineMeters: result.baselineMeters,
    }
    setErrorMessage(null)
    setSaved({ session, alignment: result, persistence: 'memory' })
    updateCapture(null)
    playCalibrationSound('complete')
  }

  const createAndPersistAnchor = useCallback(
    async (
      frame: XRFrame,
      referenceSpace: XRReferenceSpace,
      job: PendingAnchorJob,
    ) => {
      const createdAnchor = await createFrameAnchor(
        frame,
        job.alignment,
        referenceSpace,
      )
      if (!createdAnchor) return

      if (
        job.generation !== anchorGenRef.current ||
        sessionRef.current !== job.session
      ) {
        safeDeleteAnchor(createdAnchor)
        return
      }

      activeAnchorRef.current = {
        anchor: createdAnchor,
        session: job.session,
        baselineMeters: job.alignment.baselineMeters,
      }

      const handle = await requestAnchorHandle(createdAnchor)
      if (
        job.generation !== anchorGenRef.current ||
        sessionRef.current !== job.session
      ) {
        if (activeAnchorRef.current?.anchor === createdAnchor) {
          activeAnchorRef.current = null
        }
        safeDeleteAnchor(createdAnchor)
        if (handle) {
          void deleteSessionPersistentAnchor(job.session, handle)
        }
        return
      }

      if (handle) {
        persistedHandleRef.current = handle
        savePersistedAnchor({
          handle,
          baselineMeters: job.alignment.baselineMeters,
        })
        setSaved({
          session: job.session,
          alignment: job.alignment,
          persistence: 'persistent',
        })
      } else {
        setSaved({
          session: job.session,
          alignment: job.alignment,
          persistence: 'session',
        })
      }
    },
    [],
  )

  const hasActiveAnchor = useCallback(() => {
    return activeAnchorRef.current != null
  }, [])

  const onXRFrame = useCallback(
    (
      frame: XRFrame | undefined,
      referenceSpace: XRReferenceSpace | null | undefined,
      root: Group | null,
    ) => {
      if (!frame || !referenceSpace) return

      const pending = pendingAnchorRef.current
      if (pending && pending.session === frame.session) {
        pendingAnchorRef.current = null
        void createAndPersistAnchor(frame, referenceSpace, pending)
      }

      const active = activeAnchorRef.current
      if (!active || active.session !== frame.session || !root) return

      try {
        const pose = frame.getPose(active.anchor.anchorSpace, referenceSpace)
        if (!pose) return
        const { position, orientation } = pose.transform
        const yaw = extractYawFromOrientation(orientation)
        root.position.set(position.x, position.y, position.z)
        root.rotation.y = yaw

        const latest = latestAlignmentRef.current
        if (latest) {
          latest.origin[0] = position.x
          latest.origin[1] = position.y
          latest.origin[2] = position.z
          latest.yaw = yaw
        }
      } catch {
        // Stop tracking cleanly if the underlying anchor was invalidated.
        activeAnchorRef.current = null
      }
    },
    [createAndPersistAnchor],
  )

  // Auto-restore persisted WebXR anchor when entering an XRSession.
  useEffect(() => {
    sessionRef.current = session
    if (activeAnchorRef.current && activeAnchorRef.current.session !== session) {
      safeDeleteAnchor(activeAnchorRef.current.anchor)
      activeAnchorRef.current = null
    }
    pendingAnchorRef.current = null
    persistedHandleRef.current = null
    latestAlignmentRef.current = null

    if (!session) return

    const savedRecord = loadSavedAnchor()
    if (!savedRecord) return

    const capable = session as unknown as PersistentAnchorCapableSession
    if (typeof capable.restorePersistentAnchor !== 'function') return

    const known = hasKnownPersistentAnchor(session, savedRecord.handle)
    if (known === false) {
      clearPersistedAnchor()
      return
    }

    let cancelled = false
    const genAtStart = anchorGenRef.current

    getOrStartSessionRestore(session, savedRecord.handle)
      .then((restoredAnchor) => {
        if (
          cancelled ||
          genAtStart !== anchorGenRef.current ||
          sessionRef.current !== session
        ) {
          // Only delete if explicitly reset/recalibrated or session changed;
          // StrictMode mount #2 shares the same promise when cancelled === true.
          if (
            genAtStart !== anchorGenRef.current ||
            sessionRef.current !== session
          ) {
            safeDeleteAnchor(restoredAnchor)
          }
          return
        }

        const initialAlignment: TwoPointAlignment = {
          ok: true,
          origin: [0, 0, 0],
          yaw: 0,
          baselineMeters: savedRecord.baselineMeters,
        }
        activeAnchorRef.current = {
          anchor: restoredAnchor,
          session,
          baselineMeters: savedRecord.baselineMeters,
        }
        persistedHandleRef.current = savedRecord.handle
        latestAlignmentRef.current = {
          ok: true,
          origin: [...initialAlignment.origin],
          yaw: initialAlignment.yaw,
          baselineMeters: savedRecord.baselineMeters,
        }
        captureRef.current = null
        setCapture(null)
        setErrorMessage(null)
        setSaved({
          session,
          alignment: initialAlignment,
          persistence: 'persistent',
        })
      })
      .catch((err) => {
        if (
          cancelled ||
          genAtStart !== anchorGenRef.current ||
          sessionRef.current !== session
        ) {
          return
        }
        if (isInvalidAnchorError(err)) {
          clearPersistedAnchor()
        }
      })

    return () => {
      cancelled = true
    }
  }, [session])

  const pickRef = useRef(pick)
  pickRef.current = pick
  useEffect(() => {
    if (!session) return
    const selectStart = (event: XRInputSourceEvent) => {
      activeSource.current = event.inputSource
    }
    const select = (event: XRInputSourceEvent) => {
      const draft = captureRef.current
      const space = xr.getReferenceSpace()
      if (!space || !draft || draft.session !== session || performance.now() < draft.readyAt) return
      const pose = getInputPose(event.frame, event.inputSource, space)
      if (pose) pickRef.current(pose.transform.position)
    }
    session.addEventListener('selectstart', selectStart)
    session.addEventListener('select', select)
    return () => {
      session.removeEventListener('selectstart', selectStart)
      session.removeEventListener('select', select)
    }
  }, [session, xr])

  const status = current
    ? current.p1
      ? current.tooClose
        ? 'Step 2/2: Too close (<5cm) — retry P2'
        : 'Step 2/2: Touch P2 & pinch/trigger'
      : 'Step 1/2: Touch P1 & pinch/trigger'
    : alignment
      ? persistence === 'persistent'
        ? `Aligned (${alignment.baselineMeters.toFixed(2)}m · Anchored)`
        : persistence === 'session'
          ? `Aligned (${alignment.baselineMeters.toFixed(2)}m · Session)`
          : `Aligned (${alignment.baselineMeters.toFixed(2)}m)`
      : errorMessage ?? 'Unaligned'

  return {
    session,
    current,
    alignment,
    persistence,
    status,
    toggle,
    reset,
    pick,
    activeSource,
    onXRFrame,
    hasActiveAnchor,
  }
}

function Reticle({
  session, activeSource,
}: {
  session: XRSession
  activeSource: RefObject<XRInputSource | null>
}) {
  const reticle = useRef<Group>(null)
  useFrame(({ gl }, _, frame) => {
    const marker = reticle.current
    const space = gl.xr.getReferenceSpace()
    if (!marker || !frame || !space) return
    let pose = activeSource.current && getInputPose(frame, activeSource.current, space)
    if (!pose) {
      for (const source of session.inputSources) {
        pose = getInputPose(frame, source, space)
        if (pose) break
      }
    }
    marker.visible = pose != null
    if (!pose) return
    const { position, orientation } = pose.transform
    marker.position.set(position.x, position.y, position.z)
    marker.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w)
  })

  return (
    <group ref={reticle} visible={false}>
      <mesh>
        <sphereGeometry args={[0.005, 10, 8]} />
        <meshBasicMaterial color="#f8fafc" depthTest={false} />
      </mesh>
      <mesh>
        <ringGeometry args={[0.010, 0.013, 24]} />
        <meshBasicMaterial color="#7dd3fc" depthTest={false} side={2} />
      </mesh>
    </group>
  )
}

function PointMarker({ color = '#7dd3fc' }: { color?: string }) {
  return (
    <>
      <mesh>
        <sphereGeometry args={[0.012, 16, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.021, 16, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.22} depthWrite={false} />
      </mesh>
    </>
  )
}

export function CalibrationRig({
  calibration, sceneRootRef, children,
}: {
  calibration: ReturnType<typeof useCalibration>
  sceneRootRef: RefObject<Group | null>
  children: ReactNode
}) {
  const calibrationRootRef = useRef<Group>(null)
  const {
    alignment,
    current,
    session,
    pick,
    activeSource,
    onXRFrame,
    hasActiveAnchor,
  } = calibration
  const p1 = current?.p1
  const length = alignment?.baselineMeters ?? 0

  useLayoutEffect(() => {
    const root = calibrationRootRef.current
    if (!root) return
    if (!alignment) {
      root.position.set(0, 0, 0)
      root.rotation.y = 0
      return
    }
    if (hasActiveAnchor()) {
      return
    }
    root.position.set(alignment.origin[0], alignment.origin[1], alignment.origin[2])
    root.rotation.y = alignment.yaw
  }, [alignment, hasActiveAnchor])

  // Priority -1 ensures CalibrationRoot updates before LocalPresence reads SceneRoot worldMatrix.
  useFrame(({ gl }, _, frame) => {
    onXRFrame(frame, gl.xr.getReferenceSpace(), calibrationRootRef.current)
  }, -1)

  function pickOnDesktop(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation()
    pick(event.point)
  }

  return (
    <>
      <group ref={calibrationRootRef}>
        <group ref={sceneRootRef} position={alignment ? ALIGNED_SCENE_OFFSET : ZERO}>
          {children}
        </group>
        {alignment && !current && (
          <>
            <PointMarker />
            <group position-x={length}><PointMarker color="#e2e8f0" /></group>
            <axesHelper args={[0.065]} />
            <mesh position-x={length / 2}>
              <boxGeometry args={[length, 0.003, 0.003]} />
              <meshBasicMaterial color="#7dd3fc" transparent opacity={0.65} depthWrite={false} />
            </mesh>
          </>
        )}
      </group>
      {current && session && <Reticle session={session} activeSource={activeSource} />}
      {current && !session && (
        <mesh position={DESKTOP_PLANE} rotation-x={-Math.PI / 2} onClick={pickOnDesktop}>
          <planeGeometry args={[3.6, 3]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.15} depthWrite={false} />
        </mesh>
      )}
      {p1 && <group position={[p1.x, p1.y, p1.z]}><PointMarker /></group>}
    </>
  )
}
