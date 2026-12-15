import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Handle, defaultApply, type HandleState } from '@react-three/handle'
import { HandleStore } from '@pmndrs/handle'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { CUBE_SIZE_SCALES, type CubeSizeId } from './constants'
import { playGrabSound, primeAudio } from '../utils/sound'

interface GrabbableCubeProps {
  position: [number, number, number]
  accentColor: string
  cubeSize: CubeSizeId
  resetToken: number
  onGrabChange: (grabbed: boolean) => void
}

const INITIAL_EULER = new THREE.Euler(0.32, -0.45, 0.14)

// Hoisted scratch Color instances so useFrame performs zero allocations.
const scratchAccentColor = new THREE.Color()

/**
 * Multi-part directional cube wrapped in @react-three/handle <Handle>
 * supporting bare-hand pinch grab, controller grip grab, and desktop mouse drag.
 */
export function GrabbableCube({
  position,
  accentColor,
  cubeSize,
  resetToken,
  onGrabChange,
}: GrabbableCubeProps) {
  const handleStoreRef = useRef<HandleStore<unknown>>(null)
  const targetRef = useRef<THREE.Group>(null)
  const visualScaleRef = useRef<THREE.Group>(null)
  const accentMaterialRef = useRef<THREE.MeshStandardMaterial>(null)
  const beaconMaterialRef = useRef<THREE.MeshStandardMaterial>(null)

  const isHoveredRef = useRef(false)
  const isGrabbedRef = useRef(false)
  const currentScaleRef = useRef(CUBE_SIZE_SCALES[cubeSize])
  const targetScaleRef = useRef(CUBE_SIZE_SCALES[cubeSize])
  const accentColorRef = useRef(accentColor)

  useEffect(() => {
    targetScaleRef.current = CUBE_SIZE_SCALES[cubeSize]
  }, [cubeSize])

  useEffect(() => {
    accentColorRef.current = accentColor
  }, [accentColor])

  useEffect(() => {
    if (!targetRef.current) return
    if (resetToken > 0) {
      handleStoreRef.current?.cancel()
    }
    targetRef.current.position.set(0, 0, 0)
    targetRef.current.quaternion.setFromEuler(INITIAL_EULER)
    targetRef.current.scale.setScalar(1)
    isGrabbedRef.current = false
  }, [resetToken])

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

    scratchAccentColor.set(accentColorRef.current)
    const targetEmissive = isGrabbedRef.current
      ? 0.95
      : isHoveredRef.current
        ? 0.45
        : 0.15

    if (accentMaterialRef.current) {
      accentMaterialRef.current.color.copy(scratchAccentColor)
      accentMaterialRef.current.emissive.copy(scratchAccentColor)
      accentMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        accentMaterialRef.current.emissiveIntensity,
        targetEmissive,
        16,
        dt,
      )
    }

    if (beaconMaterialRef.current) {
      beaconMaterialRef.current.emissiveIntensity = THREE.MathUtils.damp(
        beaconMaterialRef.current.emissiveIntensity,
        isGrabbedRef.current ? 1.2 : 0.45,
        16,
        dt,
      )
    }
  })

  const handleApply = (state: HandleState<unknown>, target: THREE.Object3D) => {
    defaultApply(state, target)
    if (state.first) {
      isGrabbedRef.current = true
      primeAudio()
      playGrabSound(true)
      onGrabChange(true)
    } else if (state.last) {
      isGrabbedRef.current = false
      playGrabSound(false)
      onGrabChange(false)
    }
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
    <group position={position}>
      <group ref={targetRef}>
        <Handle
          ref={handleStoreRef}
          targetRef={targetRef}
          handleRef={targetRef}
          scale={false}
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
    </group>
  )
}
