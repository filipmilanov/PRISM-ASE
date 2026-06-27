import type { ConeColor } from './types'

// Editor cone-color constants - NOT interchangeable with ROS fs_msgs values.
export const CONE_COLOR_UNKNOWN: ConeColor = 0
export const CONE_COLOR_YELLOW: ConeColor = 1
export const CONE_COLOR_BLUE: ConeColor = 2
export const CONE_COLOR_ORANGE_SMALL: ConeColor = 3
export const CONE_COLOR_ORANGE_BIG: ConeColor = 4

export const CONE_MODEL_URL: Record<ConeColor, string> = {
  0: '/models/traffic-cone-mini-orange.glb',
  1: '/models/traffic-cone-mini-yellow.glb',
  2: '/models/traffic-cone-mini-blue.glb',
  3: '/models/traffic-cone-mini-orange.glb',
  4: '/models/traffic-cone-big-orange.glb',
}

// Footprint radius for click-target hit-testing (meters).
// Independent of visual cone scale — remains stable when cone rendering changes.
export const CONE_FOOTPRINT_RADIUS: Record<ConeColor, number> = {
  0: 0.1725,
  1: 0.171,
  2: 0.171,
  3: 0.1725,
  4: 0.21375,
}

export const CONE_LABEL: Record<ConeColor, string> = {
  0: 'Unknown',
  1: 'Yellow',
  2: 'Blue',
  3: 'Orange (small)',
  4: 'Orange (big)',
}
