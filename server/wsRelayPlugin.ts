import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { randomUUID } from 'node:crypto'
import type { HttpServer, Plugin } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import { ACCENT_PRESETS, CUBE_SIZE_ORDER } from '../src/scene/constants'
import {
  applyRoomAction,
  createRoomState,
  getRoomName,
  type ClientMessage,
  type Peer,
  type RoomState,
  type ServerMessage,
  type Transform,
} from '../src/net/protocol'

interface Room {
  state: RoomState
  peers: Map<WebSocket, Peer>
  nextColor: number
}

const PEER_COLORS = ['#60a5fa', '#f472b6', '#4ade80', '#facc15', '#c084fc', '#fb923c']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && value.every(Number.isFinite)
}

function parseTransform(value: unknown): Transform | undefined {
  if (!isRecord(value) || !finiteTuple(value.position, 3) || !finiteTuple(value.quaternion, 4)) return
  const [x, y, z, w] = value.quaternion
  const largest = Math.max(Math.abs(x), Math.abs(y), Math.abs(z), Math.abs(w))
  if (largest === 0) return
  const length = Math.hypot(x / largest, y / largest, z / largest, w / largest)
  return {
    position: [value.position[0], value.position[1], value.position[2]],
    quaternion: [x / largest / length, y / largest / length, z / largest / length, w / largest / length],
  }
}

function parseMessage(raw: string): ClientMessage | undefined {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return
  }
  if (!isRecord(value)) return
  switch (value.type) {
    case 'set_color': {
      const preset = ACCENT_PRESETS.find((preset) => preset.id === value.accentColorId)
      if (preset) return { type: value.type, accentColorId: preset.id }
      break
    }
    case 'set_size': {
      const size = CUBE_SIZE_ORDER.find((size) => size === value.cubeSize)
      if (size) return { type: value.type, cubeSize: size }
      break
    }
    case 'poke':
    case 'reset_cube':
    case 'grab_start':
    case 'grab_end':
      return { type: value.type }
    case 'cube_transform': {
      const transform = parseTransform(value.transform)
      if (transform) return { type: value.type, transform }
      break
    }
    case 'pose': {
      if (typeof value.aligned !== 'boolean') return
      const head = parseTransform(value.head)
      const leftHand = parseTransform(value.leftHand)
      const rightHand = parseTransform(value.rightHand)
      if (
        (value.head !== undefined && !head) ||
        (value.leftHand !== undefined && !leftHand) ||
        (value.rightHand !== undefined && !rightHand)
      ) return
      return { type: value.type, aligned: value.aligned, head, leftHand, rightHand }
    }
  }
}

function send(socket: WebSocket, payload: string) {
  if (socket.readyState === WebSocket.OPEN) {
    if (socket.bufferedAmount > 256 * 1024) socket.terminate()
    else socket.send(payload)
  }
}

function broadcast(room: Room, message: ServerMessage, except?: WebSocket) {
  const payload = JSON.stringify(message)
  for (const socket of room.peers.keys()) {
    if (socket !== except) send(socket, payload)
  }
}

export function wsRelayPlugin(): Plugin {
  let stop: (() => void) | undefined

  function attach({ httpServer }: { httpServer: HttpServer | null }) {
    if (!httpServer) return
    const server = httpServer as Server
    const relay = new WebSocketServer({ noServer: true, maxPayload: 4096 })
    const rooms = new Map<string, Room>()
    const waitingForPong = new Set<WebSocket>()

    function connect(socket: WebSocket, roomName: string) {
      let room = rooms.get(roomName)
      if (!room) {
        room = { state: createRoomState(), peers: new Map(), nextColor: 0 }
        rooms.set(roomName, room)
      }
      const currentRoom = room
      const peer: Peer = {
        peerId: randomUUID(),
        color: PEER_COLORS[room.nextColor++ % PEER_COLORS.length],
        aligned: false,
      }
      const welcome: ServerMessage = {
        type: 'welcome',
        peerId: peer.peerId,
        peerColor: peer.color,
        room: roomName,
        state: room.state,
        peers: [...room.peers.values()],
      }
      room.peers.set(socket, peer)
      send(socket, JSON.stringify(welcome))
      broadcast(room, { type: 'peer_joined', peer }, socket)

      socket.on('error', () => socket.terminate())
      socket.on('pong', () => waitingForPong.delete(socket))
      socket.on('message', (data, isBinary) => {
        if (isBinary) return
        const message = parseMessage(data.toString())
        if (!message) return
        if (message.type === 'pose') {
          const { aligned, head, leftHand, rightHand } = message
          const pose = { aligned, head, leftHand, rightHand }
          Object.assign(peer, pose)
          broadcast(currentRoom, { type: 'peer_pose', peerId: peer.peerId, pose }, socket)
          return
        }
        const patch = applyRoomAction(currentRoom.state, message, peer.peerId)
        if (patch) {
          Object.assign(currentRoom.state, patch)
          broadcast(currentRoom, { type: 'state_patch', patch })
        }
      })
      socket.on('close', () => {
        waitingForPong.delete(socket)
        currentRoom.peers.delete(socket)
        if (currentRoom.state.cubeOwnerId === peer.peerId) {
          currentRoom.state.cubeOwnerId = null
          broadcast(currentRoom, { type: 'state_patch', patch: { cubeOwnerId: null } })
        }
        broadcast(currentRoom, { type: 'peer_left', peerId: peer.peerId })
        if (currentRoom.peers.size === 0) rooms.delete(roomName)
      })
    }

    const heartbeat = setInterval(() => {
      for (const socket of relay.clients) {
        if (waitingForPong.has(socket)) socket.terminate()
        else if (socket.readyState === WebSocket.OPEN) {
          waitingForPong.add(socket)
          socket.ping()
        }
      }
    }, 15_000).unref()

    const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      let url: URL
      try {
        url = new URL(request.url ?? '/', 'http://localhost')
      } catch {
        return
      }
      if (url.pathname !== '/ws') return

      // Browsers provide Origin. Compare its host across the HTTPS tunnel as well.
      if (request.headers.origin) {
        let sameHost = false
        try {
          const origin = new URL(request.headers.origin)
          sameHost = (origin.protocol === 'http:' || origin.protocol === 'https:') &&
            origin.host === request.headers.host?.toLowerCase()
        } catch {
          // Invalid origins receive the same response as cross-origin requests.
        }
        if (!sameHost) {
          socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
          return
        }
      }

      relay.handleUpgrade(request, socket, head, (client) => {
        connect(client, getRoomName(url.searchParams.get('room')))
      })
    }

    stop = () => {
      stop = undefined
      server.off('upgrade', onUpgrade)
      server.off('close', stopRelay)
      clearInterval(heartbeat)
      for (const socket of relay.clients) socket.terminate()
      relay.close()
    }
    function stopRelay() {
      stop?.()
    }
    server.on('upgrade', onUpgrade)
    server.once('close', stopRelay)
  }

  return {
    name: 'same-origin-ws-relay',
    configureServer: attach,
    configurePreviewServer: attach,
    closeServer: () => stop?.(),
  }
}
