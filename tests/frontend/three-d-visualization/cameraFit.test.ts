import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  cameraPositionFor,
  computeTrackFit,
  VIEW_MARGIN_FRACTION,
  ELEV_MIN_DEG,
  ELEV_MAX_DEG,
} from '@/components/three-d-visualization/cameraFit'

// ---------------------------------------------------------------------------
// cameraPositionFor
// ---------------------------------------------------------------------------

describe('cameraFit: cameraPositionFor', () => {
  it('places the camera directly above the target at elevation=90°', () => {
    const out = new THREE.Vector3()
    cameraPositionFor(0, 0, 10, 0, Math.PI / 2, out)
    expect(out.x).toBeCloseTo(0)
    expect(out.y).toBeCloseTo(10)
    expect(out.z).toBeCloseTo(0)
  })

  it('places the camera at 45° elevation along azimuth=0 (+Z axis)', () => {
    // elevation=π/4: hDist = dist*cos(π/4) = √2*(1/√2) = 1, vDist = 1
    // azimuth=0: sin(0)=0, cos(0)=1
    // → camera at (tx+0, 1, tz+1)
    const out = new THREE.Vector3()
    cameraPositionFor(0, 0, Math.SQRT2, 0, Math.PI / 4, out)
    expect(out.x).toBeCloseTo(0)
    expect(out.y).toBeCloseTo(1)
    expect(out.z).toBeCloseTo(1)
  })

  it('places the camera at azimuth=π/2 (along +X axis) with 45° elevation', () => {
    // azimuth=π/2: sin(π/2)=1, cos(π/2)=0
    // hDist = cos(π/4) = 1/√2, vDist = 1/√2
    // dist = 1 → camera at (tx + 1/√2, 1/√2, tz + 0)
    const out = new THREE.Vector3()
    cameraPositionFor(0, 0, 1, Math.PI / 2, Math.PI / 4, out)
    expect(out.x).toBeCloseTo(Math.SQRT1_2)
    expect(out.y).toBeCloseTo(Math.SQRT1_2)
    expect(out.z).toBeCloseTo(0)
  })

  it('respects non-zero target offsets', () => {
    const out = new THREE.Vector3()
    const base = new THREE.Vector3()
    cameraPositionFor(0, 0, 10, 0, Math.PI / 4, base)
    cameraPositionFor(3, 7, 10, 0, Math.PI / 4, out)
    expect(out.x - base.x).toBeCloseTo(3)
    expect(out.z - base.z).toBeCloseTo(7)
    expect(out.y).toBeCloseTo(base.y)
  })

  it('returns the `out` vector (in-place mutation)', () => {
    const out = new THREE.Vector3()
    const ret = cameraPositionFor(0, 0, 10, 0, Math.PI / 4, out)
    expect(ret).toBe(out)
  })
})

// ---------------------------------------------------------------------------
// computeTrackFit — exported constants
// ---------------------------------------------------------------------------

describe('cameraFit: exported constants', () => {
  it('VIEW_MARGIN_FRACTION is a small positive number', () => {
    expect(VIEW_MARGIN_FRACTION).toBeGreaterThan(0)
    expect(VIEW_MARGIN_FRACTION).toBeLessThan(0.1)
  })

  it('elevation bounds are sane (45° – 60°)', () => {
    expect(ELEV_MIN_DEG).toBe(45)
    expect(ELEV_MAX_DEG).toBe(60)
  })
})

// ---------------------------------------------------------------------------
// computeTrackFit — smoke tests with a real projection matrix
// ---------------------------------------------------------------------------

function makeProjMatrix(fovDeg: number, aspect: number): THREE.Matrix4 {
  const cam = new THREE.PerspectiveCamera(fovDeg, aspect, 0.1, 1000)
  cam.updateProjectionMatrix()
  return cam.projectionMatrix
}

describe('cameraFit: computeTrackFit', () => {
  it('returns null for fewer than 2 points', () => {
    const proj = makeProjMatrix(60, 1)
    expect(computeTrackFit([], 60, 1, proj, 1, 200)).toBeNull()
    expect(computeTrackFit([new THREE.Vector3(0, 0, 0)], 60, 1, proj, 1, 200)).toBeNull()
  })

  it('returns null for a degenerate track (all points coincident)', () => {
    const proj = makeProjMatrix(60, 1)
    const pts = [new THREE.Vector3(5, 0, 5), new THREE.Vector3(5, 0, 5)]
    expect(computeTrackFit(pts, 60, 1, proj, 1, 200)).toBeNull()
  })

  it('returns a result within [minDist, maxDist] for a 20 m square track', () => {
    const fov = 60
    const aspect = 16 / 9
    const proj = makeProjMatrix(fov, aspect)
    const pts = [
      new THREE.Vector3(10, 0, 10),
      new THREE.Vector3(10, 0, -10),
      new THREE.Vector3(-10, 0, -10),
      new THREE.Vector3(-10, 0, 10),
    ]
    const result = computeTrackFit(pts, fov, aspect, proj, 1, 500)
    expect(result).not.toBeNull()
    expect(result!.dist).toBeGreaterThanOrEqual(1)
    expect(result!.dist).toBeLessThanOrEqual(500)
  })

  it('targets within the track footprint for a 10 m square', () => {
    const fov = 60
    const aspect = 1
    const proj = makeProjMatrix(fov, aspect)
    const pts = [
      new THREE.Vector3(5, 0, 5),
      new THREE.Vector3(5, 0, -5),
      new THREE.Vector3(-5, 0, -5),
      new THREE.Vector3(-5, 0, 5),
    ]
    const result = computeTrackFit(pts, fov, aspect, proj, 0.5, 200)!
    // The optimizer shifts the look-at point for perspective fill; it stays within the footprint.
    expect(result.targetX).toBeGreaterThanOrEqual(-6)
    expect(result.targetX).toBeLessThanOrEqual(6)
    expect(result.targetZ).toBeGreaterThanOrEqual(-6)
    expect(result.targetZ).toBeLessThanOrEqual(6)
  })

  it('returns finite azimuth and elevation', () => {
    const fov = 60
    const aspect = 1
    const proj = makeProjMatrix(fov, aspect)
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(10, 0, 0),
      new THREE.Vector3(10, 0, 10),
      new THREE.Vector3(0, 0, 10),
    ]
    const result = computeTrackFit(pts, fov, aspect, proj, 1, 200)!
    expect(Number.isFinite(result.azimuth)).toBe(true)
    expect(Number.isFinite(result.elevation)).toBe(true)
  })

  it('respects a fixed azimuth override', () => {
    const fov = 60
    const aspect = 1
    const proj = makeProjMatrix(fov, aspect)
    const pts = [
      new THREE.Vector3(-5, 0, 0),
      new THREE.Vector3(5, 0, 0),
      new THREE.Vector3(5, 0, 10),
      new THREE.Vector3(-5, 0, 10),
    ]
    const fixedAz = Math.PI / 4
    const result = computeTrackFit(pts, fov, aspect, proj, 1, 200, fixedAz)!
    expect(result.azimuth).toBeCloseTo(fixedAz)
  })
})
