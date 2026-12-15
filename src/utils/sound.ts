let sharedAudioContext: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx()
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume().catch(() => {})
  }
  return sharedAudioContext
}

/**
 * Unlock/resume the shared AudioContext on first user interaction.
 */
export function primeAudio(): void {
  getAudioContext()
}

/**
 * Short, crisp mechanical click for Poke button press.
 */
export function playPokeSound(): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'triangle'
  osc.frequency.setValueAtTime(520, now)
  osc.frequency.exponentialRampToValueAtTime(190, now + 0.055)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.22, now + 0.005)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.07)
}

/**
 * Soft two-tone chime for Ray UI panel interactions.
 */
export function playRayChime(pitchIndex = 0): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const baseFreq = 660 + (pitchIndex % 4) * 80
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(baseFreq, now)
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.09)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.14, now + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.15)
}

/**
 * Subtle pop sound for Grab start / release.
 */
export function playGrabSound(grabbed: boolean): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  if (grabbed) {
    osc.frequency.setValueAtTime(280, now)
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.05)
  } else {
    osc.frequency.setValueAtTime(400, now)
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.05)
  }

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(0.14, now + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.07)
}
