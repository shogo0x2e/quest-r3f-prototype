import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import { Group, Quaternion, Vector3 } from 'three'
import type { ClientMessage, Transform } from '../net/protocol'
import { getInputPose } from '../xr/inputPose'

const position = new Vector3()
const orientation = new Quaternion()
const inverseSceneRotation = new Quaternion()

function writeLocalPose(root: Group, target: Transform, point: Vector3, rotation: Quaternion) {
  root.worldToLocal(point).toArray(target.position)
  rotation.premultiply(inverseSceneRotation).toArray(target.quaternion)
}

function createTransform(): Transform {
  return { position: [0, 0, 0], quaternion: [0, 0, 0, 1] }
}

type PoseMessage = Extract<ClientMessage, { type: 'pose' }>

export function LocalPresence({
  sceneRoot, aligned, online, sendPose,
}: {
  sceneRoot: RefObject<Group | null>
  aligned: boolean
  online: boolean
  sendPose: (message: PoseMessage) => void
}) {
  const lastSent = useRef(-Infinity)
  const buffers = useRef({
    head: createTransform(), leftHand: createTransform(), rightHand: createTransform(),
    message: { type: 'pose', aligned: false } as PoseMessage,
  })

  useFrame(({ gl, camera, clock }, _, frame) => {
    const root = sceneRoot.current
    if (!online || !root || clock.elapsedTime - lastSent.current < 0.05) return
    lastSent.current = clock.elapsedTime

    root.updateWorldMatrix(true, false)
    root.getWorldQuaternion(inverseSceneRotation).invert()
    const { head, leftHand, rightHand, message } = buffers.current
    message.aligned = aligned
    message.head = undefined
    message.leftHand = undefined
    message.rightHand = undefined
    if (!frame) {
      camera.getWorldPosition(position)
      camera.getWorldQuaternion(orientation)
      writeLocalPose(root, head, position, orientation)
      message.head = head
    } else {
      const space = gl.xr.getReferenceSpace()
      if (!space) return
      const viewer = frame.getViewerPose(space)
      if (viewer) {
        const { position: point, orientation: rotation } = viewer.transform
        position.set(point.x, point.y, point.z)
        orientation.set(rotation.x, rotation.y, rotation.z, rotation.w)
        writeLocalPose(root, head, position, orientation)
        message.head = head
      }
      for (const source of frame.session.inputSources) {
        if (source.handedness === 'none') continue
        const pose = getInputPose(frame, source, space)
        if (!pose) continue
        const { position: point, orientation: rotation } = pose.transform
        position.set(point.x, point.y, point.z)
        orientation.set(rotation.x, rotation.y, rotation.z, rotation.w)
        if (source.handedness === 'left') {
          writeLocalPose(root, leftHand, position, orientation)
          message.leftHand = leftHand
        } else {
          writeLocalPose(root, rightHand, position, orientation)
          message.rightHand = rightHand
        }
      }
    }
    sendPose(message)
  })
  return null
}
