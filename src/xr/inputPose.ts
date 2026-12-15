export function getInputPose(
  frame: XRFrame,
  source: XRInputSource,
  referenceSpace: XRReferenceSpace,
): XRPose | null | undefined {
  if (source.hand) {
    const tip = source.hand.get('index-finger-tip')
    return tip && frame.getJointPose?.(tip, referenceSpace)
  }
  return frame.getPose(source.targetRaySpace, referenceSpace) ??
    (source.gripSpace && frame.getPose(source.gripSpace, referenceSpace))
}
