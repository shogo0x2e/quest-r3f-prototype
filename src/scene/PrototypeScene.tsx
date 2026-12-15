import { useThree } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Group } from 'three'
import { useSharedRoom } from '../net/useSharedRoom'
import type { Transform } from '../net/protocol'
import { CalibrationRig, useCalibration } from './CalibrationRig'
import {
  ACCENT_PRESETS,
  getAccentHex,
  type AccentColorId,
  type CubeSizeId,
} from './constants'
import { GrabbableCube } from './GrabbableCube'
import { LocalPresence } from './LocalPresence'
import { PokeButton } from './PokeButton'
import { RayPanel } from './RayPanel'
import { RemotePeers } from './RemotePeers'

export type AppMode = 'v1' | 'v2'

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

function SceneBackdropAndLighting({
  isPassthroughAR,
}: {
  isPassthroughAR: boolean
}) {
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
    </>
  )
}

function FloorSpatialAnchor({
  isPassthroughAR,
  accentHex,
}: {
  isPassthroughAR: boolean
  accentHex: string
}) {
  if (!isPassthroughAR) {
    return (
      <group position={[0, 0, -0.6]}>
        <gridHelper args={[6, 18, '#334155', '#1e293b']} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <ringGeometry args={[0.55, 0.58, 48]} />
          <meshBasicMaterial color={accentHex} transparent opacity={0.35} />
        </mesh>
      </group>
    )
  }

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, -0.55]}>
      <ringGeometry args={[0.45, 0.47, 48]} />
      <meshBasicMaterial color={accentHex} transparent opacity={0.22} />
    </mesh>
  )
}

/**
 * Pure local solo MVP (/v1 and / default): zero WebSocket connections,
 * zero calibration/presence components, original clean RayPanel.
 */
function SoloPrototypeScene({ isPassthroughAR }: { isPassthroughAR: boolean }) {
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
      <SceneBackdropAndLighting isPassthroughAR={isPassthroughAR} />
      <FloorSpatialAnchor
        isPassthroughAR={isPassthroughAR}
        accentHex={accentHex}
      />

      {/* 1. Poke interaction: arm's reach on the left */}
      <PokeButton
        position={[-0.22, 1.05, -0.45]}
        accentColor={accentHex}
        onPoke={handlePoke}
      />

      {/* 2. Grab interaction: arm's reach on the right */}
      <GrabbableCube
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

/**
 * Multi-user synced + 2-point colocation scene (/v2).
 */
function SharedPrototypeScene({
  isPassthroughAR,
}: {
  isPassthroughAR: boolean
}) {
  const { room, state, stateRef, peerId, peers, peerPoses, dispatch, sendPose } =
    useSharedRoom()
  const calibration = useCalibration()
  const sceneRootRef = useRef<Group>(null)

  const accentHex = getAccentHex(state.accentColorId)
  const isRemoteLocked = state.cubeOwnerId != null && state.cubeOwnerId !== peerId
  const ownerColor = isRemoteLocked
    ? peers.find((peer) => peer.peerId === state.cubeOwnerId)?.color
    : undefined

  const handlePoke = useCallback(() => {
    dispatch({ type: 'poke' })
  }, [dispatch])

  const handleSelectColor = useCallback(
    (accentColorId: AccentColorId) => {
      dispatch({ type: 'set_color', accentColorId })
    },
    [dispatch],
  )

  const handleSelectSize = useCallback(
    (cubeSize: CubeSizeId) => {
      dispatch({ type: 'set_size', cubeSize })
    },
    [dispatch],
  )

  const handleResetCube = useCallback(() => {
    dispatch({ type: 'reset_cube' })
  }, [dispatch])

  const handleGrabStart = useCallback(() => {
    dispatch({ type: 'grab_start' })
  }, [dispatch])

  const handleGrabEnd = useCallback(() => {
    dispatch({ type: 'grab_end' })
  }, [dispatch])

  const handleCubeTransform = useCallback(
    (transform: Transform) => {
      dispatch({ type: 'cube_transform', transform })
    },
    [dispatch],
  )

  return (
    <>
      <SceneBackdropAndLighting isPassthroughAR={isPassthroughAR} />

      <LocalPresence
        sceneRoot={sceneRootRef}
        aligned={calibration.alignment != null}
        online={peerId != null}
        sendPose={sendPose}
      />

      <CalibrationRig calibration={calibration} sceneRootRef={sceneRootRef}>
        <FloorSpatialAnchor
          isPassthroughAR={isPassthroughAR}
          accentHex={accentHex}
        />

        {/* 1. Poke interaction: arm's reach on the left */}
        <PokeButton
          position={[-0.22, 1.05, -0.45]}
          accentColor={accentHex}
          onPoke={handlePoke}
        />

        {/* 2. Grab interaction: arm's reach on the right */}
        <GrabbableCube
          accentColor={accentHex}
          cubeSize={state.cubeSize}
          resetToken={state.cubeResetVersion}
          roomStateRef={stateRef}
          isRemoteLocked={isRemoteLocked}
          ownerColor={ownerColor}
          onGrabStart={handleGrabStart}
          onGrabEnd={handleGrabEnd}
          onCubeTransform={handleCubeTransform}
        />

        {/* 3. Ray interaction: comfortable mid-range UI panel */}
        <RayPanel
          position={[0, 1.5, -1.25]}
          accentColorId={state.accentColorId}
          accentColorHex={accentHex}
          cubeSize={state.cubeSize}
          pokeCount={state.pokeCount}
          lastAction={state.lastAction}
          onSelectColor={handleSelectColor}
          onSelectSize={handleSelectSize}
          onResetCube={handleResetCube}
          sync={{
            connected: peerId != null,
            peerCount: peers.length,
            room,
            alignmentStatus: calibration.status,
            isCalibrating: calibration.current != null,
            isAligned: calibration.alignment != null,
            onToggleAlign: calibration.toggle,
            onResetAlign: calibration.reset,
          }}
        />

        {/* 4. Remote peer avatars in SceneRoot local space */}
        <RemotePeers peers={peers} poses={peerPoses} />
      </CalibrationRig>
    </>
  )
}

/**
 * Main MR/VR prototype scene routing between Solo MVP (/v1, /) and
 * Multi-User Sync + 2-Point Colocation (/v2).
 */
export function PrototypeScene({ mode }: { mode: AppMode }) {
  const xrMode = useXR((s) => s.mode)
  const isPassthroughAR = xrMode === 'immersive-ar'

  return mode === 'v2' ? (
    <SharedPrototypeScene isPassthroughAR={isPassthroughAR} />
  ) : (
    <SoloPrototypeScene isPassthroughAR={isPassthroughAR} />
  )
}
