import type { CameraMode } from './CameraController'

// Per-session persistence of the 3D viewer's camera so that switching panels and
// returning restores the same view (mode, angle, zoom, pan). Kept separate from
// the track-state cache (see ThreeDVisualizationPage) so neither parses the
// other's payload.
const STORAGE_KEY = 'prism.3d-camera-view'
const SCHEMA_VERSION = 1

export interface PersistedCameraView {
  /** The viewer's chosen camera mode (ignores the editor's forced free orbit). */
  mode: CameraMode
  /** Chase-camera orbit: zoom radius, polar angle, manual azimuth offset. */
  chase: { radius: number; theta: number; phi: number }
  /** Bird's-eye view: height above ground, pan, and whether it was ever fit. */
  overview: { height: number; panX: number; panZ: number; initialized: boolean }
  /** Free orbit camera pose + look target (three.js space). */
  free: {
    posX: number
    posY: number
    posZ: number
    tgtX: number
    tgtY: number
    tgtZ: number
    /** Whether a free view was ever established (vs. defaulting to track fit). */
    saved: boolean
  }
}

const MODES: ReadonlySet<string> = new Set<CameraMode>(['free', 'chase', 'overview'])

function isFinite3(...values: number[]): boolean {
  return values.every((v) => typeof v === 'number' && Number.isFinite(v))
}

export function loadCameraView(): PersistedCameraView | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: number } & Partial<PersistedCameraView>
    if (parsed.v !== SCHEMA_VERSION) return null
    const { mode, chase, overview, free } = parsed
    if (!mode || !MODES.has(mode) || !chase || !overview || !free) return null
    if (!isFinite3(chase.radius, chase.theta, chase.phi)) return null
    if (!isFinite3(overview.height, overview.panX, overview.panZ)) return null
    if (!isFinite3(free.posX, free.posY, free.posZ, free.tgtX, free.tgtY, free.tgtZ)) return null
    return {
      mode,
      chase: { radius: chase.radius, theta: chase.theta, phi: chase.phi },
      overview: {
        height: overview.height,
        panX: overview.panX,
        panZ: overview.panZ,
        initialized: Boolean(overview.initialized),
      },
      free: {
        posX: free.posX,
        posY: free.posY,
        posZ: free.posZ,
        tgtX: free.tgtX,
        tgtY: free.tgtY,
        tgtZ: free.tgtZ,
        saved: Boolean(free.saved),
      },
    }
  } catch {
    return null
  }
}

export function saveCameraView(state: PersistedCameraView): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ v: SCHEMA_VERSION, ...state }))
  } catch {
    // Best-effort: a full/locked sessionStorage just means no restore next time.
  }
}
