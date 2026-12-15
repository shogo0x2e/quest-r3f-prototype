import { useCallback, useEffect, useRef, useState } from 'react'
import {
  applyRoomAction,
  createRoomState,
  getRoomName,
  type ClientMessage,
  type Peer,
  type PeerPose,
  type RoomAction,
  type RoomState,
  type ServerMessage,
} from './protocol'

const LOCAL_PEER = 'local'

export function useSharedRoom() {
  const [room] = useState(() => getRoomName(new URLSearchParams(location.search).get('room')))
  const [state, setState] = useState(createRoomState)
  const [snapshot] = useState(createRoomState)
  const stateRef = useRef(snapshot)
  const [peerId, setPeerId] = useState<string | null>(null)
  const peerIdRef = useRef<string | null>(null)
  const [peers, setPeers] = useState<Peer[]>([])
  const peerPoses = useRef(new Map<string, PeerPose>())
  const socketRef = useRef<WebSocket | null>(null)

  const patchState = useCallback((patch: Partial<RoomState>) => {
    const current = stateRef.current
    Object.assign(current, patch)
    // Transform packets are read directly by the render loop.
    if (Object.keys(patch).some((key) => key !== 'cubeTransform')) setState({ ...current })
  }, [])

  useEffect(() => {
    const poses = peerPoses.current
    let disposed = false
    let retryDelay = 500
    let retry: ReturnType<typeof setTimeout>
    let welcomeTimeout: ReturnType<typeof setTimeout>

    function reconnect() {
      retry = setTimeout(connect, retryDelay)
      retryDelay = Math.min(retryDelay * 2, 8000)
    }

    function connect() {
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
      let socket: WebSocket
      try {
        socket = new WebSocket(`${scheme}//${location.host}/ws?room=${room}`)
      } catch {
        reconnect()
        return
      }
      socketRef.current = socket
      welcomeTimeout = setTimeout(() => socket.close(), 5000)

      socket.onmessage = (event) => {
        let message: ServerMessage
        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }
        switch (message?.type) {
          case 'welcome':
            clearTimeout(welcomeTimeout)
            retryDelay = 500
            peerIdRef.current = message.peerId
            stateRef.current = message.state
            poses.clear()
            for (const peer of message.peers) poses.set(peer.peerId, peer)
            setState({ ...message.state })
            setPeers(message.peers)
            setPeerId(message.peerId)
            break
          case 'state_patch':
            patchState(message.patch)
            break
          case 'peer_joined':
            poses.set(message.peer.peerId, message.peer)
            setPeers((current) => [...current, message.peer])
            break
          case 'peer_left':
            poses.delete(message.peerId)
            setPeers((current) => current.filter((peer) => peer.peerId !== message.peerId))
            break
          case 'peer_pose':
            poses.set(message.peerId, message.pose)
            break
        }
      }
      socket.onerror = () => socket.close()
      socket.onclose = () => {
        clearTimeout(welcomeTimeout)
        socketRef.current = null
        peerIdRef.current = null
        poses.clear()
        setPeerId(null)
        setPeers([])
        patchState({ cubeOwnerId: null })
        if (!disposed) reconnect()
      }
    }

    // Deferral also avoids a connection canceled by React's development effect replay.
    retry = setTimeout(connect, 0)
    return () => {
      disposed = true
      clearTimeout(retry)
      clearTimeout(welcomeTimeout)
      const socket = socketRef.current
      socketRef.current = null
      peerIdRef.current = null
      if (!socket) return
      socket.onmessage = socket.onclose = socket.onerror = null
      socket.close()
    }
  }, [patchState, room])

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN || peerIdRef.current == null) return false
    socket.send(JSON.stringify(message))
    return true
  }, [])

  const dispatch = useCallback((action: RoomAction) => {
    if (
      action.type === 'cube_transform' &&
      (stateRef.current.cubeOwnerId == null ||
        stateRef.current.cubeOwnerId === peerIdRef.current)
    ) {
      stateRef.current.cubeTransform = action.transform
    }
    if (send(action)) return
    const patch = applyRoomAction(stateRef.current, action, LOCAL_PEER)
    if (patch) patchState(patch)
  }, [patchState, send])

  const sendPose = useCallback((message: Extract<ClientMessage, { type: 'pose' }>) => {
    if ((socketRef.current?.bufferedAmount ?? 0) < 16 * 1024) send(message)
  }, [send])

  return { room, state, stateRef, peerId, peers, peerPoses, dispatch, sendPose }
}
