import { ACCENT_PRESETS, type AccentColorId, type CubeSizeId } from '../scene/constants'

export type Position = [number, number, number]
export type Quaternion = [number, number, number, number]

export interface Transform {
  position: Position
  quaternion: Quaternion
}

export interface PeerPose {
  aligned: boolean
  head?: Transform
  leftHand?: Transform
  rightHand?: Transform
}

export interface Peer extends PeerPose {
  peerId: string
  color: string
}

export interface RoomState {
  accentColorId: AccentColorId
  cubeSize: CubeSizeId
  pokeCount: number
  lastAction: string
  cubeTransform: Transform
  cubeOwnerId: string | null
  cubeResetVersion: number
}

export type RoomAction =
  | { type: 'set_color'; accentColorId: AccentColorId }
  | { type: 'set_size'; cubeSize: CubeSizeId }
  | { type: 'poke' | 'reset_cube' | 'grab_start' | 'grab_end' }
  | { type: 'cube_transform'; transform: Transform }

export type ClientMessage = RoomAction | ({ type: 'pose' } & PeerPose)

export type ServerMessage =
  | { type: 'welcome'; peerId: string; peerColor: string; room: string; state: RoomState; peers: Peer[] }
  | { type: 'state_patch'; patch: Partial<RoomState> }
  | { type: 'peer_joined'; peer: Peer }
  | { type: 'peer_left'; peerId: string }
  | { type: 'peer_pose'; peerId: string; pose: PeerPose }

export const DEFAULT_CUBE_TRANSFORM: Transform = {
  position: [0.22, 1.1, -0.5],
  quaternion: [0, 0, 0, 1],
}

export function getRoomName(room: string | null): string {
  return room != null && /^[a-zA-Z0-9_-]{1,32}$/.test(room) ? room : 'default'
}

export function createRoomState(): RoomState {
  return {
    accentColorId: 'cyan',
    cubeSize: 'M',
    pokeCount: 0,
    lastAction: 'Ready',
    cubeTransform: DEFAULT_CUBE_TRANSFORM,
    cubeOwnerId: null,
    cubeResetVersion: 0,
  }
}

export function applyRoomAction(state: RoomState, action: RoomAction, peerId: string): Partial<RoomState> | undefined {
  switch (action.type) {
    case 'set_color':
      return {
        accentColorId: action.accentColorId,
        lastAction: `Color: ${ACCENT_PRESETS.find((preset) => preset.id === action.accentColorId)?.label}`,
      }
    case 'set_size':
      return { cubeSize: action.cubeSize, lastAction: `Size: ${action.cubeSize}` }
    case 'poke': {
      const pokeCount = state.pokeCount + 1
      return { pokeCount, lastAction: `Poked Button (#${pokeCount})` }
    }
    case 'reset_cube':
      return {
        cubeTransform: DEFAULT_CUBE_TRANSFORM,
        cubeOwnerId: null,
        cubeResetVersion: state.cubeResetVersion + 1,
        lastAction: 'Cube Reset',
      }
    case 'grab_start':
      if (state.cubeOwnerId == null) return { cubeOwnerId: peerId, lastAction: 'Grabbed Cube' }
      break
    case 'grab_end':
      if (state.cubeOwnerId === peerId) return { cubeOwnerId: null, lastAction: 'Released Cube' }
      break
    case 'cube_transform':
      if (state.cubeOwnerId == null || state.cubeOwnerId === peerId) return { cubeTransform: action.transform }
      break
  }
}
