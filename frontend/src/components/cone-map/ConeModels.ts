import type { ConeColor } from './types'

export const CONE_MODEL_URL: Record<ConeColor, string> = {
  0: '/models/traffic-cone-mini-orange.glb',
  1: '/models/traffic-cone-mini-yellow.glb',
  2: '/models/traffic-cone-mini-blue.glb',
  3: '/models/traffic-cone-mini-orange.glb',
  4: '/models/traffic-cone-big-orange.glb',
}

// Scale applied to every cone
export const CONE_RENDER_SCALE = 1.5

// Add additional radius to the cones, so they do not overlap
export const CONE_FOOTPRINT_RADIUS: Record<ConeColor, number> = {
  0: 0.115 * CONE_RENDER_SCALE,
  1: 0.114 * CONE_RENDER_SCALE,
  2: 0.114 * CONE_RENDER_SCALE,
  3: 0.115 * CONE_RENDER_SCALE,
  4: 0.1425 * CONE_RENDER_SCALE,
}

export const CONE_LABEL: Record<ConeColor, string> = {
  0: 'Unknown',
  1: 'Yellow',
  2: 'Blue',
  3: 'Orange (small)',
  4: 'Orange (big)',
}
