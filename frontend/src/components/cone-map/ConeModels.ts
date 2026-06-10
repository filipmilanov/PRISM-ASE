import type { ConeColor } from './types'

export const CONE_MODEL_URL: Record<ConeColor, string> = {
  0: '/models/traffic-cone-mini-orange.glb',
  1: '/models/traffic-cone-mini-yellow.glb',
  2: '/models/traffic-cone-mini-blue.glb',
  3: '/models/traffic-cone-mini-orange.glb',
  4: '/models/traffic-cone-big-orange.glb',
}

export const CONE_LABEL: Record<ConeColor, string> = {
  0: 'Unknown',
  1: 'Yellow',
  2: 'Blue',
  3: 'Orange (small)',
  4: 'Orange (big)',
}
