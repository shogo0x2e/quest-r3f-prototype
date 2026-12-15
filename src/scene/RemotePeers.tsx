import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import { Group, Quaternion, Vector3 } from 'three'
import type { Peer, PeerPose, Transform } from '../net/protocol'

const targetPosition = new Vector3()
const targetQuaternion = new Quaternion()

function updateMarker(marker: Group | null, pose: Transform | undefined, blend: number) {
  if (!marker) return
  if (!pose) {
    marker.visible = false
    return
  }
  if (!marker.visible) {
    marker.position.fromArray(pose.position)
    marker.quaternion.fromArray(pose.quaternion)
    marker.visible = true
    return
  }
  marker.position.lerp(targetPosition.fromArray(pose.position), blend)
  marker.quaternion.slerp(targetQuaternion.fromArray(pose.quaternion), blend)
}

function RemotePeer({
  peer, poses,
}: {
  peer: Peer
  poses: RefObject<Map<string, PeerPose>>
}) {
  const head = useRef<Group>(null)
  const left = useRef<Group>(null)
  const right = useRef<Group>(null)
  const wasAligned = useRef(peer.aligned)
  useFrame((_, delta) => {
    const pose = poses.current.get(peer.peerId)
    const blend = pose?.aligned !== wasAligned.current ? 1 : 1 - Math.exp(-18 * delta)
    wasAligned.current = pose?.aligned ?? false
    updateMarker(head.current, pose?.head, blend)
    updateMarker(left.current, pose?.leftHand, blend)
    updateMarker(right.current, pose?.rightHand, blend)
  })

  return (
    <>
      <group ref={head} visible={false}>
        <mesh position={[0, 0, -0.07]}>
          <boxGeometry args={[0.16, 0.075, 0.055]} />
          <meshBasicMaterial color={peer.color} transparent opacity={0.58} depthWrite={false} />
        </mesh>
      </group>
      <group ref={left} visible={false}><HandOrb color={peer.color} /></group>
      <group ref={right} visible={false}><HandOrb color={peer.color} /></group>
    </>
  )
}

function HandOrb({ color }: { color: string }) {
  return (
    <mesh>
      <sphereGeometry args={[0.027, 12, 8]} />
      <meshBasicMaterial color={color} transparent opacity={0.68} depthWrite={false} />
    </mesh>
  )
}

export function RemotePeers({ peers, poses }: { peers: Peer[]; poses: RefObject<Map<string, PeerPose>> }) {
  return peers.map((peer) => <RemotePeer key={peer.peerId} peer={peer} poses={poses} />)
}
