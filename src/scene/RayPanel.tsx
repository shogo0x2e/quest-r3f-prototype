import { Container, Text, withOpacity } from '@react-three/uikit'
import {
  ACCENT_PRESETS,
  CUBE_SIZE_ORDER,
  type AccentColorId,
  type CubeSizeId,
} from './constants'
import { playRayChime, primeAudio } from '../utils/sound'

interface RayPanelProps {
  position: [number, number, number]
  accentColorId: AccentColorId
  accentColorHex: string
  cubeSize: CubeSizeId
  pokeCount: number
  lastAction: string
  onSelectColor: (id: AccentColorId) => void
  onSelectSize: (size: CubeSizeId) => void
  onResetCube: () => void
}

function stopEvent(event: unknown) {
  if (
    event &&
    typeof event === 'object' &&
    'stopPropagation' in event &&
    typeof (event as { stopPropagation?: () => void }).stopPropagation ===
      'function'
  ) {
    ;(event as { stopPropagation: () => void }).stopPropagation()
  }
}

/**
 * Spatial Flexbox UI built exclusively with @react-three/uikit so it renders
 * natively inside WebGL/WebXR (operable via hand pinch ray, controller ray, or mouse).
 */
export function RayPanel({
  position,
  accentColorId,
  accentColorHex,
  cubeSize,
  pokeCount,
  lastAction,
  onSelectColor,
  onSelectSize,
  onResetCube,
}: RayPanelProps) {
  return (
    <group position={position}>
      <Container
        pixelSize={0.0018}
        width={430}
        padding={22}
        gap={16}
        flexDirection="column"
        backgroundColor={withOpacity('#0f172a', 0.92)}
        borderColor={accentColorHex}
        borderWidth={2}
        borderRadius={24}
      >
        {/* Header */}
        <Container
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
        >
          <Container flexDirection="column" gap={2}>
            <Text fontSize={20} fontWeight="bold" color="#f8fafc">
              QUEST R3F LAB
            </Text>
            <Text fontSize={12} color="#94a3b8">
              Spatial Ray Control Panel
            </Text>
          </Container>

          <Container
            paddingX={12}
            paddingY={6}
            borderRadius={999}
            backgroundColor="#1e293b"
            borderColor={accentColorHex}
            borderWidth={1.5}
          >
            <Text fontSize={12} fontWeight="medium" color={accentColorHex}>
              WebXR Ready
            </Text>
          </Container>
        </Container>

        {/* Telemetry row */}
        <Container flexDirection="row" gap={12}>
          <Container
            flexGrow={1}
            padding={12}
            borderRadius={14}
            backgroundColor="#1e293b"
            flexDirection="column"
            gap={4}
          >
            <Text fontSize={11} color="#94a3b8">
              LAST ACTION
            </Text>
            <Text fontSize={14} fontWeight="semi-bold" color="#f8fafc">
              {lastAction}
            </Text>
          </Container>

          <Container
            width={116}
            padding={12}
            borderRadius={14}
            backgroundColor="#1e293b"
            flexDirection="column"
            gap={4}
            alignItems="center"
          >
            <Text fontSize={11} color="#94a3b8">
              POKES
            </Text>
            <Text fontSize={18} fontWeight="bold" color={accentColorHex}>
              {String(pokeCount)}
            </Text>
          </Container>
        </Container>

        {/* Accent color swatches */}
        <Container flexDirection="column" gap={8}>
          <Text fontSize={12} fontWeight="medium" color="#cbd5e1">
            Accent Color
          </Text>
          <Container flexDirection="row" gap={10}>
            {ACCENT_PRESETS.map((preset, index) => {
              const selected = preset.id === accentColorId
              return (
                <Container
                  key={preset.id}
                  flexGrow={1}
                  paddingY={10}
                  paddingX={8}
                  borderRadius={12}
                  backgroundColor={selected ? '#1e293b' : '#162032'}
                  borderColor={selected ? preset.hex : '#334155'}
                  borderWidth={selected ? 2.5 : 1}
                  flexDirection="row"
                  justifyContent="center"
                  alignItems="center"
                  gap={8}
                  cursor="pointer"
                  hover={{ backgroundColor: '#26354d' }}
                  active={{ transformScale: 0.96 }}
                  onClick={(e) => {
                    stopEvent(e)
                    primeAudio()
                    playRayChime(index)
                    onSelectColor(preset.id)
                  }}
                >
                  <Container
                    width={14}
                    height={14}
                    borderRadius={999}
                    backgroundColor={preset.hex}
                  />
                  <Text
                    fontSize={13}
                    fontWeight={selected ? 'bold' : 'medium'}
                    color="#f8fafc"
                  >
                    {preset.label}
                  </Text>
                </Container>
              )
            })}
          </Container>
        </Container>

        {/* Cube size selector + Reset button */}
        <Container flexDirection="row" gap={12} alignItems="flex-end">
          <Container flexDirection="column" gap={8} flexGrow={1}>
            <Text fontSize={12} fontWeight="medium" color="#cbd5e1">
              Cube Size
            </Text>
            <Container flexDirection="row" gap={8}>
              {CUBE_SIZE_ORDER.map((sizeId, index) => {
                const selected = sizeId === cubeSize
                return (
                  <Container
                    key={sizeId}
                    flexGrow={1}
                    paddingY={10}
                    borderRadius={12}
                    backgroundColor={selected ? accentColorHex : '#1e293b'}
                    borderColor={selected ? accentColorHex : '#334155'}
                    borderWidth={1.5}
                    justifyContent="center"
                    alignItems="center"
                    cursor="pointer"
                    hover={{
                      backgroundColor: selected ? accentColorHex : '#2a3a54',
                    }}
                    active={{ transformScale: 0.96 }}
                    onClick={(e) => {
                      stopEvent(e)
                      primeAudio()
                      playRayChime(index + 1)
                      onSelectSize(sizeId)
                    }}
                  >
                    <Text
                      fontSize={14}
                      fontWeight="bold"
                      color={selected ? '#0f172a' : '#e2e8f0'}
                    >
                      {sizeId}
                    </Text>
                  </Container>
                )
              })}
            </Container>
          </Container>

          <Container
            width={136}
            paddingY={11}
            borderRadius={12}
            backgroundColor="#334155"
            borderColor="#475569"
            borderWidth={1.5}
            justifyContent="center"
            alignItems="center"
            cursor="pointer"
            hover={{ backgroundColor: '#475569' }}
            active={{ transformScale: 0.96 }}
            onClick={(e) => {
              stopEvent(e)
              primeAudio()
              playRayChime(3)
              onResetCube()
            }}
          >
            <Text fontSize={13} fontWeight="semi-bold" color="#f8fafc">
              Reset Cube
            </Text>
          </Container>
        </Container>
      </Container>
    </group>
  )
}
