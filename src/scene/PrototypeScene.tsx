import { useThree } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useCallback, useEffect, useState } from 'react'
import {
  ACCENT_PRESETS,
  getAccentHex,
  type AccentColorId,
  type CubeSizeId,
} from './constants'
import { GrabbableCube } from './GrabbableCube'
import { PokeButton } from './PokeButton'
import { RayPanel } from './RayPanel'

function DesktopCameraSetup() {
  const camera = useThree((s) => s.camera)
  const isInXR = useXR((s) => s.session != null)

  useEffect(() => {
    if (!isInXR) {
      camera.lookAt(0, 1.08, -0.78)
    }
  }, [camera, isInXR])

  return null
}

/**
 * Main MR/VR prototype scene placing Poke, Grab, and Ray targets at ergonomic
 * Quest reach distances, with transparent passthrough in immersive-ar mode.
 */
export function PrototypeScene() {
  const xrMode = useXR((s) => s.mode)
  const isPassthroughAR = xrMode === 'immersive-ar'

  const [accentColorId, setAccentColorId] = useState<AccentColorId>('cyan')
  const [cubeSize, setCubeSize] = useState<CubeSizeId>('M')
  const [pokeCount, setPokeCount] = useState(0)
  const [resetToken, setResetToken] = useState(0)
  const [lastAction, setLastAction] = useState('Ready')

  const accentHex = getAccentHex(accentColorId)

  const handlePoke = useCallback(() => {
    setPokeCount((prev) => {
      const next = prev + 1
      setLastAction(`Poked Button (#${next})`)
      return next
    })
  }, [])

  const handleGrabChange = useCallback((grabbed: boolean) => {
    setLastAction(grabbed ? 'Grabbed Cube' : 'Released Cube')
  }, [])

  const handleSelectColor = useCallback((id: AccentColorId) => {
    setAccentColorId(id)
    const label = ACCENT_PRESETS.find((p) => p.id === id)?.label ?? id
    setLastAction(`Color: ${label}`)
  }, [])

  const handleSelectSize = useCallback((size: CubeSizeId) => {
    setCubeSize(size)
    setLastAction(`Size: ${size}`)
  }, [])

  const handleResetCube = useCallback(() => {
    setResetToken((prev) => prev + 1)
    setLastAction('Cube Reset')
  }, [])

  return (
    <>
      <DesktopCameraSetup />

      {/* Transparent canvas in AR passthrough; sleek dark studio backdrop in desktop / VR */}
      {!isPassthroughAR && <color attach="background" args={['#0b1120']} />}

      <ambientLight intensity={0.75} />
      <hemisphereLight args={['#e2e8f0', '#1e293b', 0.65]} />
      <directionalLight position={[1.5, 2.8, 2.0]} intensity={1.4} />
      <directionalLight
        position={[-1.8, 1.4, -1.0]}
        intensity={0.55}
        color="#93c5fd"
      />

      {/* Floor spatial anchor */}
      {!isPassthroughAR ? (
        <group position={[0, 0, -0.6]}>
          <gridHelper args={[6, 18, '#334155', '#1e293b']} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
            <ringGeometry args={[0.55, 0.58, 48]} />
            <meshBasicMaterial color={accentHex} transparent opacity={0.35} />
          </mesh>
        </group>
      ) : (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.004, -0.55]}
        >
          <ringGeometry args={[0.45, 0.47, 48]} />
          <meshBasicMaterial color={accentHex} transparent opacity={0.22} />
        </mesh>
      )}

      {/* 1. Poke interaction: arm's reach on the left */}
      <PokeButton
        position={[-0.22, 1.05, -0.45]}
        accentColor={accentHex}
        onPoke={handlePoke}
      />

      {/* 2. Grab interaction: arm's reach on the right */}
      <GrabbableCube
        position={[0.22, 1.1, -0.5]}
        accentColor={accentHex}
        cubeSize={cubeSize}
        resetToken={resetToken}
        onGrabChange={handleGrabChange}
      />

      {/* 3. Ray interaction: comfortable mid-range UI panel */}
      <RayPanel
        position={[0, 1.38, -1.25]}
        accentColorId={accentColorId}
        accentColorHex={accentHex}
        cubeSize={cubeSize}
        pokeCount={pokeCount}
        lastAction={lastAction}
        onSelectColor={handleSelectColor}
        onSelectSize={handleSelectSize}
        onResetCube={handleResetCube}
      />
    </>
  )
}
