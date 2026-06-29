// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  loadCameraView,
  saveCameraView,
} from '@/components/three-d-visualization/cameraViewStorage'
import type { PersistedCameraView } from '@/components/three-d-visualization/cameraViewStorage'

const VALID_VIEW: PersistedCameraView = {
  mode: 'chase',
  chase: { radius: 10, theta: 1.2, phi: 0.8 },
  overview: { height: 50, panX: 0, panZ: 0, initialized: true },
  free: { posX: 1, posY: 2, posZ: 3, tgtX: 0, tgtY: 0, tgtZ: 0, saved: true },
}

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('cameraViewStorage', () => {
  it('returns null when nothing is stored', () => {
    expect(loadCameraView()).toBeNull()
  })

  it('round-trips a valid camera view', () => {
    saveCameraView(VALID_VIEW)
    expect(loadCameraView()).toEqual(VALID_VIEW)
  })

  it('round-trips each camera mode', () => {
    for (const mode of ['free', 'chase', 'overview'] as const) {
      saveCameraView({ ...VALID_VIEW, mode })
      expect(loadCameraView()!.mode).toBe(mode)
    }
  })

  it('last write wins', () => {
    saveCameraView({ ...VALID_VIEW, mode: 'chase' })
    saveCameraView({ ...VALID_VIEW, mode: 'overview' })
    expect(loadCameraView()!.mode).toBe('overview')
  })

  it('returns null when schema version does not match', () => {
    window.sessionStorage.setItem(
      'prism.3d-camera-view',
      JSON.stringify({ v: 99, ...VALID_VIEW }),
    )
    expect(loadCameraView()).toBeNull()
  })

  it('returns null when camera mode is invalid', () => {
    window.sessionStorage.setItem(
      'prism.3d-camera-view',
      JSON.stringify({ v: 1, ...VALID_VIEW, mode: 'sideways' }),
    )
    expect(loadCameraView()).toBeNull()
  })

  it('returns null when a chase field is non-finite (stored as null)', () => {
    window.sessionStorage.setItem(
      'prism.3d-camera-view',
      JSON.stringify({ v: 1, ...VALID_VIEW, chase: { radius: null, theta: 1, phi: 1 } }),
    )
    expect(loadCameraView()).toBeNull()
  })

  it('returns null when a free-camera field is non-finite (stored as null)', () => {
    window.sessionStorage.setItem(
      'prism.3d-camera-view',
      JSON.stringify({
        v: 1,
        ...VALID_VIEW,
        free: { posX: null, posY: 0, posZ: 0, tgtX: 0, tgtY: 0, tgtZ: 0, saved: false },
      }),
    )
    expect(loadCameraView()).toBeNull()
  })

  it('returns null when a required block is missing', () => {
    const { chase: _c, ...withoutChase } = VALID_VIEW as any
    window.sessionStorage.setItem(
      'prism.3d-camera-view',
      JSON.stringify({ v: 1, ...withoutChase }),
    )
    expect(loadCameraView()).toBeNull()
  })

  it('returns null for malformed JSON', () => {
    window.sessionStorage.setItem('prism.3d-camera-view', 'not-json')
    expect(loadCameraView()).toBeNull()
  })
})
