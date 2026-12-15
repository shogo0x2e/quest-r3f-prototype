import { createXRStore } from '@react-three/xr'

/**
 * Shared XRStore configured for Meta Quest passthrough AR (`enterAR()`),
 * bare-hand tracking (Ray / Touch-Poke / Grab pointers), controllers,
 * and automatic Meta Quest 3 desktop emulation (`iwer`) on localhost.
 */
export const xrStore = createXRStore({
  emulate: {
    type: 'metaQuest3',
  },
  hand: {
    rayPointer: true,
    grabPointer: true,
    touchPointer: {
      hoverRadius: 0.1,
      downRadius: 0.03,
    },
  },
  controller: {
    rayPointer: true,
    grabPointer: true,
  },
  handTracking: true,
})
