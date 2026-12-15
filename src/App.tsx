import { Canvas } from '@react-three/fiber'
import { XR } from '@react-three/xr'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { PrototypeScene } from './scene/PrototypeScene'
import { primeAudio } from './utils/sound'
import { xrStore } from './xr/store'

function useXRSessionActive(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => xrStore.subscribe(onStoreChange),
    () => xrStore.getState().session != null,
    () => false,
  )
}

export function App() {
  const isInXR = useXRSessionActive()
  const [xrError, setXrError] = useState<string | null>(null)

  const handleEnterAR = useCallback(async () => {
    primeAudio()
    setXrError(null)
    try {
      await xrStore.enterAR()
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to enter AR session'
      setXrError(message)
    }
  }, [])

  const handleEnterVR = useCallback(async () => {
    primeAudio()
    setXrError(null)
    try {
      await xrStore.enterVR()
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to enter VR session'
      setXrError(message)
    }
  }, [])

  const handleExitXR = useCallback(async () => {
    await xrStore.getState().session?.end()
  }, [])

  return (
    <div className="app-shell">
      <Canvas
        gl={{ alpha: true, antialias: true }}
        camera={{ position: [0, 1.38, 0.58], fov: 55, near: 0.05, far: 40 }}
      >
        <XR store={xrStore}>
          <PrototypeScene />
        </XR>
      </Canvas>

      {/* Minimal 2D entry HUD (never used for spatial in-XR UI) */}
      <div className="hud-overlay">
        {!isInXR ? (
          <div className="entry-card">
            <div className="entry-header">
              <div>
                <h1 className="entry-title">Quest R3F Prototype</h1>
                <p className="entry-subtitle">
                  WebXR Passthrough MVP — Ray / Poke / Grab
                </p>
              </div>
              <div className="cta-group">
                <button
                  type="button"
                  className="cta-primary"
                  onClick={() => void handleEnterAR()}
                >
                  Enter AR (Passthrough)
                </button>
                <button
                  type="button"
                  className="cta-secondary"
                  onClick={() => void handleEnterVR()}
                >
                  Enter VR
                </button>
              </div>
            </div>

            <div className="legend-row">
              <div className="legend-item">
                <span className="legend-badge">Poke</span>
                <span>Left button: index finger push / click</span>
              </div>
              <div className="legend-item">
                <span className="legend-badge">Grab</span>
                <span>Right cube: pinch / grip / drag</span>
              </div>
              <div className="legend-item">
                <span className="legend-badge">Ray</span>
                <span>Center panel: ray pinch / click</span>
              </div>
            </div>

            {xrError && <p className="error-banner">{xrError}</p>}
          </div>
        ) : (
          <button
            type="button"
            className="exit-pill"
            onClick={() => void handleExitXR()}
          >
            Exit XR
          </button>
        )}
      </div>
    </div>
  )
}

export default App
