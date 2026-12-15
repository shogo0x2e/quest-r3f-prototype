# AGENTS.md — `quest-r3f-prototype`

Guidelines for AI coding agents working in this repository.

## Project Overview

Meta Quest × React Three Fiber (WebXR) rapid prototyping MVP demonstrating three spatial interactions in a single passthrough MR (`immersive-ar`) scene:
1. **Ray** (`src/scene/RayPanel.tsx`) — Spatial Flexbox UI built with `@react-three/uikit`, operated via hand pinch ray, controller ray, or desktop pointer.
2. **Poke** (`src/scene/PokeButton.tsx`) — Near-field pushable 3D pedestal button operated via direct index-finger touch (`DefaultXRHandTouchPointer`) or desktop click, with spring depression, color/emissive flash, and Web Audio tactile click.
3. **Grab** (`src/scene/GrabbableCube.tsx`) — Multi-part directional cube wrapped in `@react-three/handle` `<Handle>` supporting bare-hand and controller grab, translate, and rotate.

## Strict Technical Constraints (Non-Negotiable)

1. **NEVER use `@react-three/drei` `<Html>` for spatial UI.**
   DOM overlays do not render inside immersive WebXR sessions. Always use `@react-three/uikit` (`<Container>`, `<Text>`, etc.) for in-scene UI.
2. **NEVER call React `setState` inside `useFrame`.**
   Per-frame animation (button depression, emissive decay, smooth scale damping) must mutate Three.js objects directly via `useRef`. React state updates may only happen on discrete interaction events (`onClick`, `onPointerDown`, `onGrabChange`).
3. **NEVER allocate Three.js objects (`new THREE.Vector3()`, `new THREE.Color()`, `new THREE.Quaternion()`, etc.) inside `useFrame`.**
   Hoist reusable scratch instances outside components / outside `useFrame` to prevent GC pauses and VR frame drops.
4. **Public Repo Hygiene:**
   Never commit personal domains, absolute local filesystem paths, or secrets.

## Architecture & Key Files

- `server/wsRelayPlugin.ts` — Vite dev/preview HTTP server plugin attaching a same-origin WebSocket relay at `/ws` (`?room=<name>`, sanitized `^[a-zA-Z0-9_-]{1,32}$`, default `'default'`). Leaves Vite HMR upgrades untouched, validates JSON messages, tracks authoritative room state and `cubeOwnerId`, and cleans up disconnected peers/empty rooms.
- `src/net/protocol.ts` — Shared message/state schema (`RoomState`, `RoomAction`, `Peer`, `ClientMessage`, `ServerMessage`), `DEFAULT_CUBE_TRANSFORM`, `getRoomName`, and deterministic `applyRoomAction`.
- `src/net/useSharedRoom.ts` — React hook connecting to `${ws|wss}://${location.host}/ws?room=...` with exponential backoff reconnect and seamless offline fallback. Keeps high-frequency `cubeTransform` and `peerPoses` in `useRef`s to avoid React re-renders during frame updates.
- `src/xr/calibration.ts` — Pure `computeTwoPointAlignment(p1, p2)` rejecting horizontal XZ baselines `< 0.05` m, computing `origin = [p1.x, p1.y, p1.z]` and `yaw = Math.atan2(-(p2.z - p1.z), p2.x - p1.x)`, `yawToQuaternion(yaw)`, `extractYawFromOrientation(orientation)`, `extractAlignmentFromAnchorPose(position, orientation, baselineMeters)` (gravity-leveled horizontal yaw from local `+X`), plus `ALIGNED_SCENE_OFFSET = [0.25, -0.95, 0.20]`.
- `src/xr/persistentAnchor.ts` — WebXR Persistent Anchor lifecycle helpers (`createFrameAnchor`, `requestAnchorHandle`, `getOrStartSessionRestore` deduplicated per `XRSession` for React 19 `StrictMode`, `deleteSessionPersistentAnchor`, `hasKnownPersistentAnchor` supporting both `Set<string>` and `string[]`, and `localStorage` persistence under `quest-r3f-v2-colocation-anchor-v1`).
- `src/xr/inputPose.ts` — Helper extracting XR input pose (`index-finger-tip` joint for hands, `targetRaySpace` / `gripSpace` fallback for controllers).
- `src/xr/store.ts` — `createXRStore` configured for `immersive-ar` passthrough with optional `anchors: true`, hand tracking (Ray / Touch-Poke / Grab), controllers, and `iwer` Meta Quest 3 desktop emulation.
- `src/utils/sound.ts` — Zero-asset Web Audio API synthesizer (`playPokeSound`, `playRayChime`, `playGrabSound`, `playCalibrationSound`).
- `src/scene/constants.ts` — Shared accent palette, cube size presets, and initial action labels.
- `src/scene/CalibrationRig.tsx` — Coordinate hierarchy `<group ref={calibrationRootRef}>` -> `<group ref={sceneRootRef}>` (`SceneRoot` contract: all synced object transforms and peer poses live strictly in `SceneRoot` local space), XR `select` capture with 500 ms grace period, live reticle, `P1`/baseline markers, desktop 2-click fallback plane, per-frame `XRAnchor` tracking (`useFrame` priority `-1` before `LocalPresence` with zero React `setState` or allocations), and automatic persistent anchor restoration/reset in `/v2`.
- `src/scene/LocalPresence.tsx` — Converts local viewer + hand/controller poses into `SceneRoot` local coordinates and throttles `pose` broadcasts (~20 Hz).
- `src/scene/RemotePeers.tsx` — Renders translucent head visors + hand orbs in `SceneRoot` local space with smooth per-frame interpolation (zero allocations).
- `src/scene/PrototypeScene.tsx` — Routes by pathname between **Solo MVP (`/v1`, `/` default)** (zero WebSocket traffic, no `CalibrationRig`/`LocalPresence`/`RemotePeers`, clean `RayPanel` without Sync section) and **Shared + 2-Point Colocation (`/v2`, optional `?room=`)** (`useSharedRoom` + `useCalibration` + `SceneRoot` hierarchy).
- `src/App.tsx` — `<Canvas>` + `<XR>` + minimal 2D entry UI (`Enter AR (Passthrough)` / `Enter VR`) with 1-tap `v1 Solo (/v1)` / `v2 Shared (/v2)` switcher links.
- `src/scene/PokeButton.tsx` — Direct pushable button at arm's reach.
- `src/scene/GrabbableCube.tsx` — `<Handle>`-wrapped directional cube in `SceneRoot` space with ownership locking, ~30 Hz transform broadcast, and smooth remote `lerp`/`slerp`.
- `src/scene/RayPanel.tsx` — `@react-three/uikit` spatial control panel with Sync & Colocation controls.
- `vite.config.ts` — Plain HTTP `localhost:5173` (no self-signed cert plugin) with `wsRelayPlugin()`, `allowedHosts` for `*.trycloudflare.com`, and optional `VITE_TUNNEL_HMR=1`.

## Verification Commands

```sh
npm run typecheck   # tsc --noEmit (must exit 0)
npm run build       # vite build (must exit 0)
npm test            # tsx --test tests/*.test.ts (must exit 0)
npm run dev         # Local HTTP dev server + iwer desktop emulator
npm run dev:tunnel  # Vite bound to --host with HMR clientPort=443 for Quick Tunnel
npm run tunnel      # Separate cloudflared Quick Tunnel process (keeps URL stable)
```
