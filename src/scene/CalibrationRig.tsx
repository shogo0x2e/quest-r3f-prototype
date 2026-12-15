import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Group } from 'three'
import { playCalibrationSound, primeAudio } from '../utils/sound'
import { ALIGNED_SCENE_OFFSET, computeTwoPointAlignment, type Point3, type TwoPointAlignment } from '../xr/calibration'
import { getInputPose } from '../xr/inputPose'
import type { Position } from '../net/protocol'

type Capture = {
  session: XRSession | undefined
  readyAt: number
  p1?: Point3
  tooClose?: boolean
}

const ZERO: Position = [0, 0, 0]
const DESKTOP_PLANE: Position = [0, 0.85, -1.3]

export function useCalibration() {
  const session = useXR((state) => state.session)
  const xr = useThree((state) => state.gl.xr)
  const activeSource = useRef<XRInputSource | null>(null)
  const captureRef = useRef<Capture | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const [saved, setSaved] = useState<{ session: typeof session; alignment: TwoPointAlignment } | null>(null)
  const current = capture?.session === session ? capture : null
  const alignment = saved?.session === session ? saved?.alignment : undefined

  function updateCapture(next: Capture | null) {
    captureRef.current = next
    setCapture(next)
  }

  function toggle() {
    primeAudio()
    if (captureRef.current?.session === session && captureRef.current != null) {
      updateCapture(null)
    } else {
      activeSource.current = null
      updateCapture({ session, readyAt: performance.now() + 500 })
    }
  }

  function reset() {
    updateCapture(null)
    setSaved(null)
  }

  function pick(point: Point3) {
    const draft = captureRef.current
    if (!draft || draft.session !== session || performance.now() < draft.readyAt) return
    if (!draft.p1) {
      updateCapture({ ...draft, p1: { x: point.x, y: point.y, z: point.z } })
      playCalibrationSound('p1')
      return
    }
    const result = computeTwoPointAlignment(draft.p1, point)
    if (!result.ok) {
      updateCapture({ ...draft, tooClose: true })
      playCalibrationSound('error')
      return
    }
    setSaved({ session, alignment: result })
    updateCapture(null)
    playCalibrationSound('complete')
  }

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
      ? `Aligned (${alignment.baselineMeters.toFixed(2)}m)`
      : 'Unaligned'

  return { session, current, alignment, status, toggle, reset, pick, activeSource }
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
  const { alignment, current, session, pick, activeSource } = calibration
  const p1 = current?.p1
  const length = alignment?.baselineMeters ?? 0

  function pickOnDesktop(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation()
    pick(event.point)
  }

  return (
    <>
      <group ref={calibrationRootRef} position={alignment?.origin ?? ZERO} rotation-y={alignment?.yaw ?? 0}>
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
