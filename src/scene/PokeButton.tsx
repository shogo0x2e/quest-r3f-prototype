import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { playPokeSound, primeAudio } from '../utils/sound'

interface PokeButtonProps {
  position: [number, number, number]
  accentColor: string
  onPoke: () => void
}

const BUTTON_REST_Z = 0.028
const BUTTON_TRAVEL = 0.022
const BUTTON_TILT: [number, number, number] = [-0.45, 0.18, 0]

// Hoisted scratch Color instances so useFrame performs zero allocations.
const scratchAccentColor = new THREE.Color()
const scratchPressedColor = new THREE.Color('#ffffff')
const scratchDisplayColor = new THREE.Color()

/**
 * Near-field pushable 3D button pedestal operable via direct index-finger Poke
 * (DefaultXRHandTouchPointer) or desktop pointer click.
 */
export function PokeButton({
  position,
  accentColor,
  onPoke,
}: PokeButtonProps) {
  const capGroupRef = useRef<THREE.Group>(null)
  const capMaterialRef = useRef<THREE.MeshStandardMaterial>(null)
  const collarMaterialRef = useRef<THREE.MeshStandardMaterial>(null)

  const isHoveredRef = useRef(false)
  const isPressedRef = useRef(false)
  const pressProgressRef = useRef(0)
  const flashRef = useRef(0)
  const accentColorRef = useRef(accentColor)

  useEffect(() => {
    accentColorRef.current = accentColor
  }, [accentColor])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const targetPress = isPressedRef.current ? 1 : 0

    pressProgressRef.current = THREE.MathUtils.damp(
      pressProgressRef.current,
      targetPress,
      isPressedRef.current ? 32 : 16,
      dt,
    )
    flashRef.current = THREE.MathUtils.damp(flashRef.current, 0, 10, dt)

    if (capGroupRef.current) {
      capGroupRef.current.position.z =
        BUTTON_REST_Z - pressProgressRef.current * BUTTON_TRAVEL
    }

    scratchAccentColor.set(accentColorRef.current)

    if (capMaterialRef.current) {
      scratchDisplayColor
        .copy(scratchAccentColor)
        .lerp(scratchPressedColor, flashRef.current * 0.65)
      capMaterialRef.current.color.copy(scratchDisplayColor)
      capMaterialRef.current.emissive.copy(scratchAccentColor)
      const hoverBoost = isHoveredRef.current ? 0.35 : 0.12
      capMaterialRef.current.emissiveIntensity =
        hoverBoost + flashRef.current * 1.4
    }

    if (collarMaterialRef.current) {
      collarMaterialRef.current.emissive.copy(scratchAccentColor)
      collarMaterialRef.current.emissiveIntensity = isHoveredRef.current
        ? 0.9
        : 0.35
    }
  })

  const handlePointerEnter = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    isHoveredRef.current = true
  }

  const handlePointerLeave = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    isHoveredRef.current = false
    isPressedRef.current = false
  }

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (isPressedRef.current) return
    isPressedRef.current = true
    flashRef.current = 1
    primeAudio()
    playPokeSound()
    onPoke()
  }

  const handlePointerRelease = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    isPressedRef.current = false
  }

  return (
    <group position={position} rotation={BUTTON_TILT}>
      {/* Pedestal backing */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.015]}>
        <cylinderGeometry args={[0.095, 0.105, 0.04, 32]} />
        <meshStandardMaterial
          color="#1e293b"
          metalness={0.6}
          roughness={0.35}
        />
      </mesh>

      {/* Glowing bezel ring */}
      <mesh position={[0, 0, 0.008]}>
        <torusGeometry args={[0.076, 0.006, 16, 40]} />
        <meshStandardMaterial
          ref={collarMaterialRef}
          color="#0f172a"
          emissive={accentColor}
          emissiveIntensity={0.35}
          metalness={0.3}
          roughness={0.3}
        />
      </mesh>

      {/* Movable pushable cap */}
      <group ref={capGroupRef} position={[0, 0, BUTTON_REST_Z]}>
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          onPointerEnter={handlePointerEnter}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
        >
          <cylinderGeometry args={[0.066, 0.071, 0.036, 32]} />
          <meshStandardMaterial
            ref={capMaterialRef}
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={0.12}
            metalness={0.18}
            roughness={0.28}
          />
        </mesh>

        {/* Tactile center dimple indicator */}
        <mesh position={[0, 0, 0.019]}>
          <ringGeometry args={[0.018, 0.026, 24]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.45} />
        </mesh>
      </group>
    </group>
  )
}
