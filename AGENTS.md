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

- `src/xr/store.ts` — `createXRStore` configured for `immersive-ar` passthrough, hand tracking (Ray / Touch-Poke / Grab), controllers, and `iwer` Meta Quest 3 desktop emulation.
- `src/utils/sound.ts` — Zero-asset Web Audio API synthesizer (`playPokeSound`, `playRayChime`, `playGrabSound`).
- `src/scene/constants.ts` — Shared accent palette, cube size presets, and initial action labels.
- `src/scene/PrototypeScene.tsx` — Scene layout, passthrough vs. desktop/VR backdrop, lighting, and discrete state coordination.
- `src/scene/PokeButton.tsx` — Direct pushable button at arm's reach.
- `src/scene/GrabbableCube.tsx` — `<Handle>`-wrapped directional cube at grab reach.
- `src/scene/RayPanel.tsx` — `@react-three/uikit` spatial control panel at mid-range ray distance.
- `src/App.tsx` — `<Canvas>` + `<XR>` + minimal 2D entry UI (`Enter AR (Passthrough)` / `Enter VR`).
- `vite.config.ts` — Plain HTTP `localhost:5173` (no self-signed cert plugin) with `allowedHosts` for `*.trycloudflare.com` and optional `VITE_TUNNEL_HMR=1`.

## Verification Commands

```sh
npm run typecheck   # tsc --noEmit (must exit 0)
npm run build       # vite build (must exit 0)
npm run dev         # Local HTTP dev server + iwer desktop emulator
npm run dev:tunnel  # Vite bound to --host with HMR clientPort=443 for Quick Tunnel
npm run tunnel      # Separate cloudflared Quick Tunnel process (keeps URL stable)
```
