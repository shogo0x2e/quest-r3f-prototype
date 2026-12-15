export type AccentColorId = 'cyan' | 'emerald' | 'amber' | 'rose'
export type CubeSizeId = 'S' | 'M' | 'L'

export interface AccentPreset {
  id: AccentColorId
  label: string
  hex: string
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: 'cyan', label: 'Cyan', hex: '#38bdf8' },
  { id: 'emerald', label: 'Emerald', hex: '#34d399' },
  { id: 'amber', label: 'Amber', hex: '#fbbf24' },
  { id: 'rose', label: 'Rose', hex: '#fb7185' },
] as const

export const CUBE_SIZE_SCALES: Record<CubeSizeId, number> = {
  S: 0.14,
  M: 0.2,
  L: 0.26,
}

export const CUBE_SIZE_ORDER: readonly CubeSizeId[] = ['S', 'M', 'L'] as const

export function getAccentHex(id: AccentColorId): string {
  return ACCENT_PRESETS.find((preset) => preset.id === id)?.hex ?? '#38bdf8'
}
