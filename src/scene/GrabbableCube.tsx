import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Handle, defaultApply, type HandleState } from '@react-three/handle'
import { HandleStore } from '@pmndrs/handle'
import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { CUBE_SIZE_SCALES, type CubeSizeId } from './constants'
import { DEFAULT_CUBE_TRANSFORM, type RoomState, type Transform } from '../net/protocol'
import { playGrabSound, primeAudio } from '../utils/sound'

interface GrabbableCubeProps {
  accentColor: string
  cubeSize: CubeSizeId
  resetToken: number
  roomStateRef?: RefObject<RoomState>
  isRemoteLocked?: boolean
  ownerColor?: string
  onGrabChange?: (grabbed: boolean) => void
  onGrabStart?: () => void
  onGrabEnd?: () => void
  onCubeTransform?: (transform: Transform) => void
}

const INITIAL_SOLO_EULER = new THREE.Euler(0.32, -0.45, 0.14)

// Hoisted scratch instances so useFrame performs zero allocations.
const scratchAccentColor = new THREE.Color()
const scratchOwnerColor = new THREE.Color()
const scratchWhiteColor = new THREE.Color('#ffffff')
const scratchTargetPos = new THREE.Vector3()
const scratchTargetQuat = new THREE.Quaternion()

/**
 * Multi-part directional cube wrapped in @react-three/handle <Handle>
 * supporting bare-hand pinch grab, controller grip grab, desktop drag,
 * and optional multi-user ownership + transform synchronization in SceneRoot space.
 */
export function GrabbableCube({
  accentColor,
  cubeSize,
  resetToken,
  roomStateRef,
  isRemoteLocked = false,
  ownerColor,
  onGrabChange,
  onGrabStart,
  onGrabEnd,
  onCubeTransform,
}: GrabbableCubeProps) {
  const handleStoreRef = useRef<HandleStore<unknown>>(null)
  const targetRef = useRef<THREE.Group>(null)
  const visualScaleRef = useRef<THREE.Group>(null)
  const accentMaterialRef = useRef<THREE.MeshStandardMaterial>(null)
  const beaconMaterialRef = useRef<THREE.MeshStandardMaterial>(null)

  const isHoveredRef = useRef(false)
  const isGrabbedRef = useRef(false)
  const isRemoteLockedRef = useRef(isRemoteLocked)
  const ownerColorRef = useRef(ownerColor)
  const currentScaleRef = useRef(CUBE_SIZE_SCALES[cubeSize])
  const targetScaleRef = useRef(CUBE_SIZE_SCALES[cubeSize])
  const accentColorRef = useRef(accentColor)

  const lastSentTimeRef = useRef(0)
  const lastSentPosRef = useRef(new THREE.Vector3())
  const lastSentQuatRef = useRef(new THREE.Quaternion())
  const transformBufferRef = useRef<Transform>({
    position: [0, 0, 0],
    quaternion: [0, 0, 0, 1],
  })

  useEffect(() => {
    const target = targetRef.current
    if (!target) return
    if (roomStateRef) {
      const initial = roomStateRef.current.cubeTransform
      target.position.fromArray(initial.position)
      target.quaternion.fromArray(initial.quaternion)
    } else {
      target.position.fromArray(DEFAULT_CUBE_TRANSFORM.position)
      target.quaternion.setFromEuler(INITIAL_SOLO_EULER)
    }
  }, [roomStateRef])

  useEffect(() => {
    targetScaleRef.current = CUBE_SIZE_SCALES[cubeSize]
  }, [cubeSize])

  useEffect(() => {
    accentColorRef.current = accentColor
  }, [accentColor])

  useEffect(() => {
    isRemoteLockedRef.current = isRemoteLocked
    if (isRemoteLocked && isGrabbedRef.current) {
      handleStoreRef.current?.cancel()
      isGrabbedRef.current = false
    }
  }, [isRemoteLocked])

  useEffect(() => {
    ownerColorRef.current = ownerColor
  }, [ownerColor])

  useEffect(() => {
    if (!targetRef.current) return
    if (resetToken > 0) {
      handleStoreRef.current?.cancel()
    }
    targetRef.current.position.fromArray(DEFAULT_CUBE_TRANSFORM.position)
    if (roomStateRef) {
      targetRef.current.quaternion.fromArray(DEFAULT_CUBE_TRANSFORM.quaternion)
    } else {
      targetRef.current.quaternion.setFromEuler(INITIAL_SOLO_EULER)
    }
    targetRef.current.scale.setScalar(1)
    isGrabbedRef.current = false
  }, [resetToken, roomStateRef])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)

    currentScaleRef.current = THREE.MathUtils.damp(
      currentScaleRef.current,
      targetScaleRef.current,
      14,
      dt,
    )

    if (visualScaleRef.current) {
      visualScaleRef.current.scale.setScalar(currentScaleRef.current)
    }

    if (roomStateRef && !isGrabbedRef.current && targetRef.current) {
      const remote = roomStateRef.current.cubeTransform
      const blend = 1 - Math.exp(-18 * dt)
      targetRef.current.position.lerp(
        scratchTargetPos.fromArray(remote.position),
        blend,
      )
      targetRef.current.quaternion.slerp(
        scratchTargetQuat.fromArray(remote.quaternion),
        blend,
      )
    }

    scratchAccentColor.set(accentColorRef.current)
    const locked = isRemoteLockedRef.current
    const hasOwnerTint = locked && ownerColorRef.current != null
    if (hasOwnerTint && ownerColorRef.current) {
      scratchOwnerColor.set(ownerColorRef.current)
    }

    const targetEmissive = locked
      ? 0.65
      : isGrabbedRef.current
        ? 0.95
        : isHoveredRef.current
          ? 0.45
          : 0.15

    if (accentMaterialRef.current) {
      accentMaterialRef.current.color.copy(scratchAccentColor)
      accentMaterialRef.current.emissive.copy(
        hasOwnerTint ? scratchOwnerColor : scratchAccentColor,
      )
      accentMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        accentMaterialRef.current.emissiveIntensity,
        targetEmissive,
        16,
        dt,
      )
    }

    if (beaconMaterialRef.current) {
      const beaconTargetColor = hasOwnerTint
        ? scratchOwnerColor
        : scratchWhiteColor
      beaconMaterialRef.current.color.copy(beaconTargetColor)
      beaconMaterialRef.current.emissive.copy(beaconTargetColor)
      beaconMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        beaconMaterialRef.current.emissiveIntensity,
        locked ? 0.95 : isGrabbedRef.current ? 1.2 : 0.45,
        16,
        dt,
      )
    }
  })

  const handleApply = (state: HandleState<unknown>, target: THREE.Object3D) => {
    defaultApply(state, target)
    const buffer = transformBufferRef.current
    if (state.first) {
      isGrabbedRef.current = true
      lastSentPosRef.current.copy(target.position)
      lastSentQuatRef.current.copy(target.quaternion)
      lastSentTimeRef.current = 0
      primeAudio()
      playGrabSound(true)
      onGrabChange?.(true)
      onGrabStart?.()
      return
    }
    if (state.last) {
      isGrabbedRef.current = false
      target.position.toArray(buffer.position)
      target.quaternion.toArray(buffer.quaternion)
      playGrabSound(false)
      onCubeTransform?.({
        position: [...buffer.position],
        quaternion: [...buffer.quaternion],
      })
      onGrabChange?.(false)
      onGrabEnd?.()
      return
    }
    if (!onCubeTransform) return
    const now = performance.now()
    if (now - lastSentTimeRef.current < 33) return
    const posMoved =
      target.position.distanceToSquared(lastSentPosRef.current) > 1e-6
    const rotMoved =
      Math.abs(target.quaternion.dot(lastSentQuatRef.current)) < 0.99999
    if (!posMoved && !rotMoved) return
    lastSentTimeRef.current = now
    lastSentPosRef.current.copy(target.position)
    lastSentQuatRef.current.copy(target.quaternion)
    target.position.toArray(buffer.position)
    target.quaternion.toArray(buffer.quaternion)
    onCubeTransform({
      position: [...buffer.position],
      quaternion: [...buffer.quaternion],
    })
  }

  const handlePointerEnter = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    isHoveredRef.current = true
  }

  const handlePointerLeave = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    isHoveredRef.current = false
  }

  return (
    <group ref={targetRef} position={DEFAULT_CUBE_TRANSFORM.position}>
      <Handle
        ref={handleStoreRef}
        targetRef={targetRef}
        handleRef={targetRef}
        scale={false}
        filter={() => !isRemoteLockedRef.current}
        apply={handleApply}
      >
        <group
          ref={visualScaleRef}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
        >
          {/* Dark matte core */}
          <mesh>
            <boxGeometry args={[0.92, 0.92, 0.92]} />
            <meshStandardMaterial
              color="#1e293b"
              metalness={0.35}
              roughness={0.45}
            />
          </mesh>

          {/* Raised accent bands along X/Y/Z so orientation is clearly legible */}
          <mesh>
            <boxGeometry args={[1.0, 0.24, 1.0]} />
            <meshStandardMaterial
              ref={accentMaterialRef}
              color={accentColor}
              emissive={accentColor}
              emissiveIntensity={0.15}
              metalness={0.2}
              roughness={0.3}
            />
          </mesh>

          {/* Top orientation stripe (+Y) */}
          <mesh position={[0, 0.49, 0]}>
            <boxGeometry args={[0.42, 0.06, 0.42]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#f8fafc"
              emissiveIntensity={0.2}
              roughness={0.35}
            />
          </mesh>

          {/* Front directional beacon (+Z) */}
          <mesh position={[0, 0, 0.48]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.05, 24]} />
            <meshStandardMaterial
              ref={beaconMaterialRef}
              color="#ffffff"
              emissive="#ffffff"
              emissiveIntensity={0.45}
              roughness={0.2}
            />
          </mesh>
        </group>
      </Handle>
    </group>
  )
}
