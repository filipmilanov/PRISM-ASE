import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  createClosedLoopPoints,
  computeTrackBordersInThree,
  closestPointOnPolyline,
  computeCumulativeLengths,
  normalizeClosestResult,
  getPointAndDirectionAtS,
  computeCrossSectionEndpoints,
  estimateTrackHalfWidth,
} from '@/components/three-d-visualization/trackBorders'
import type { ConeDatum } from '@/components/three-d-visualization/ConeModels'
import { CROSS_SECTION_LINE_LIFT, FALLBACK_TRACK_HALF_WIDTH_M } from '@/constants'

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// Build a minimal ConeDatum at an ENU position (x east, y north, z up=0).
const cone = (enuX: number, enuY: number): ConeDatum => ({
  position: { x: enuX, y: enuY, z: 0 },
  startingPosition: { x: enuX, y: enuY, z: 0 },
  orientation: { x: 0, y: 0, z: 0, w: 1 },
  color: 0,
})

// ---------------------------------------------------------------------------
// createClosedLoopPoints
// ---------------------------------------------------------------------------

describe('trackBorders: createClosedLoopPoints', () => {
  it('returns the input unchanged for 0 or 1 points', () => {
    expect(createClosedLoopPoints([])).toEqual([])
    const single = [v3(1, 0, 0)]
    expect(createClosedLoopPoints(single)).toBe(single)
  })

  it('does not append when first and last point are already the same', () => {
    const pts = [v3(0, 0, 0), v3(1, 0, 0), v3(0, 0, 0)]
    const result = createClosedLoopPoints(pts)
    expect(result.length).toBe(3)
  })

  it('appends a clone of the first point to close an open polyline', () => {
    const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(5, 0, 5)]
    const result = createClosedLoopPoints(pts)
    expect(result.length).toBe(4)
    expect(result[3].equals(pts[0])).toBe(true)
    expect(result[3]).not.toBe(pts[0]) // clone, not the same reference
  })
})

// ---------------------------------------------------------------------------
// computeTrackBordersInThree
// ---------------------------------------------------------------------------

describe('trackBorders: computeTrackBordersInThree', () => {
  it('produces left and right borders of the same length as input', () => {
    const pts = [v3(0, 0, 0), v3(10, 0, 0), v3(20, 0, 0)]
    const { leftBorder, rightBorder } = computeTrackBordersInThree(pts, 2)
    expect(leftBorder.length).toBe(3)
    expect(rightBorder.length).toBe(3)
  })

  it('offsets borders by exactly halfWidth for a straight X-axis line', () => {
    // Forward direction is +X; left perpendicular = cross(Y-up, +X) = -Z direction...
    // Wait: left perp = (-dir.z, 0, dir.x) = (0, 0, 1) when dir=(1,0,0)
    const pts = [v3(0, 0, 0), v3(10, 0, 0)]
    const { leftBorder, rightBorder } = computeTrackBordersInThree(pts, 3)
    // For forward +X: perpX = -0 = 0, perpZ = 1
    expect(leftBorder[0].z).toBeCloseTo(3)
    expect(rightBorder[0].z).toBeCloseTo(-3)
    expect(leftBorder[0].x).toBeCloseTo(0)
    expect(rightBorder[0].x).toBeCloseTo(0)
  })

  it('left and right borders are symmetric about the centerline', () => {
    const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]
    const hw = 2.5
    const { leftBorder, rightBorder } = computeTrackBordersInThree(pts, hw)
    for (let i = 0; i < pts.length; i++) {
      const midX = (leftBorder[i].x + rightBorder[i].x) / 2
      const midZ = (leftBorder[i].z + rightBorder[i].z) / 2
      expect(midX).toBeCloseTo(pts[i].x)
      expect(midZ).toBeCloseTo(pts[i].z)
    }
  })

  it('handles a single-point input without throwing', () => {
    const { leftBorder, rightBorder } = computeTrackBordersInThree([v3(0, 0, 0)], 1)
    expect(leftBorder.length).toBe(1)
    expect(rightBorder.length).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// closestPointOnPolyline
// ---------------------------------------------------------------------------

describe('trackBorders: closestPointOnPolyline', () => {
  it('returns null for fewer than 2 points', () => {
    expect(closestPointOnPolyline([], v3(0, 0, 0))).toBeNull()
    expect(closestPointOnPolyline([v3(0, 0, 0)], v3(0, 0, 0))).toBeNull()
  })

  it('finds the closest point on a segment midpoint', () => {
    const pts = [v3(0, 0, 0), v3(10, 0, 0)]
    const result = closestPointOnPolyline(pts, v3(5, 0, 2))
    expect(result).not.toBeNull()
    expect(result!.point.x).toBeCloseTo(5)
    expect(result!.point.z).toBeCloseTo(0)
    expect(result!.index).toBe(0)
    expect(result!.t).toBeCloseTo(0.5)
  })

  it('clamps to the segment endpoint for a point beyond the end', () => {
    const pts = [v3(0, 0, 0), v3(10, 0, 0)]
    const result = closestPointOnPolyline(pts, v3(15, 0, 0))
    expect(result!.t).toBeCloseTo(1)
    expect(result!.point.x).toBeCloseTo(10)
  })

  it('selects the nearest segment for a multi-segment polyline', () => {
    const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]
    const result = closestPointOnPolyline(pts, v3(7, 0, 1))
    // Closest segment is [5,10] (index 1)
    expect(result!.index).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// computeCumulativeLengths
// ---------------------------------------------------------------------------

describe('trackBorders: computeCumulativeLengths', () => {
  it('returns [] for fewer than 2 points', () => {
    expect(computeCumulativeLengths([])).toEqual([])
    expect(computeCumulativeLengths([v3(0, 0, 0)])).toEqual([])
  })

  it('starts at 0 and ends at total arc length', () => {
    const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]
    const lengths = computeCumulativeLengths(pts)
    expect(lengths[0]).toBeCloseTo(0)
    expect(lengths[1]).toBeCloseTo(5)
    expect(lengths[2]).toBeCloseTo(10)
  })

  it('measures real 3D distances', () => {
    // A right-angle turn: (0,0,0) → (3,0,0) → (3,4,0) — distances 3 and 4
    const pts = [v3(0, 0, 0), v3(3, 0, 0), v3(3, 4, 0)]
    const lengths = computeCumulativeLengths(pts)
    expect(lengths[2]).toBeCloseTo(7)
  })
})

// ---------------------------------------------------------------------------
// normalizeClosestResult
// ---------------------------------------------------------------------------

describe('trackBorders: normalizeClosestResult', () => {
  it('returns 0 when totalLength is below the arc-length epsilon', () => {
    const r = { index: 0, t: 0.5, point: v3(0, 0, 0) }
    expect(normalizeClosestResult([0, 1], 1e-9, r)).toBe(0)
  })

  it('normalizes the midpoint of a single-segment polyline to 0.5', () => {
    const pts = [v3(0, 0, 0), v3(10, 0, 0)]
    const lengths = computeCumulativeLengths(pts)
    const r = { index: 0, t: 0.5, point: v3(5, 0, 0) }
    expect(normalizeClosestResult(lengths, 10, r)).toBeCloseTo(0.5)
  })

  it('normalizes the start and end of a 2-segment polyline', () => {
    const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]
    const lengths = computeCumulativeLengths(pts)
    const total = lengths[lengths.length - 1]
    const start = { index: 0, t: 0, point: pts[0] }
    const end = { index: 1, t: 1, point: pts[2] }
    expect(normalizeClosestResult(lengths, total, start)).toBeCloseTo(0)
    expect(normalizeClosestResult(lengths, total, end)).toBeCloseTo(1)
  })
})

// ---------------------------------------------------------------------------
// getPointAndDirectionAtS
// ---------------------------------------------------------------------------

describe('trackBorders: getPointAndDirectionAtS', () => {
  it('returns null for fewer than 2 points', () => {
    expect(getPointAndDirectionAtS([], [], 10, 0.5)).toBeNull()
    expect(getPointAndDirectionAtS([v3(0, 0, 0)], [0], 0, 0)).toBeNull()
  })

  const pts = [v3(0, 0, 0), v3(5, 0, 0), v3(10, 0, 0)]
  const lengths = computeCumulativeLengths(pts)
  const total = lengths[lengths.length - 1]

  it('returns the first point at s=0', () => {
    const r = getPointAndDirectionAtS(pts, lengths, total, 0)!
    expect(r.point.x).toBeCloseTo(0)
  })

  it('returns the last point at s=1', () => {
    const r = getPointAndDirectionAtS(pts, lengths, total, 1)!
    expect(r.point.x).toBeCloseTo(10)
  })

  it('returns the midpoint at s=0.5', () => {
    const r = getPointAndDirectionAtS(pts, lengths, total, 0.5)!
    expect(r.point.x).toBeCloseTo(5)
  })

  it('returns a unit forward direction along +X for a horizontal straight line', () => {
    const r = getPointAndDirectionAtS(pts, lengths, total, 0.5)!
    expect(r.direction.x).toBeCloseTo(1)
    expect(r.direction.z).toBeCloseTo(0)
    expect(r.direction.length()).toBeCloseTo(1)
  })

  it('clamps s outside [0,1]', () => {
    const lo = getPointAndDirectionAtS(pts, lengths, total, -1)!
    const hi = getPointAndDirectionAtS(pts, lengths, total, 2)!
    expect(lo.point.x).toBeCloseTo(0)
    expect(hi.point.x).toBeCloseTo(10)
  })
})

// ---------------------------------------------------------------------------
// computeCrossSectionEndpoints
// ---------------------------------------------------------------------------

describe('trackBorders: computeCrossSectionEndpoints', () => {
  it('offsets left and right by exactly halfWidth perpendicular to forward', () => {
    // Forward = +X → perpendicular (left) = +Z
    const center = v3(5, 0, 0)
    const dir = v3(1, 0, 0)
    const { left, right } = computeCrossSectionEndpoints(center, dir, 3)
    expect(left.z).toBeCloseTo(3)
    expect(right.z).toBeCloseTo(-3)
    expect(left.x).toBeCloseTo(5)
    expect(right.x).toBeCloseTo(5)
  })

  it('lifts both endpoints by CROSS_SECTION_LINE_LIFT above the centerline Y', () => {
    const center = v3(0, 1, 0)
    const { left, right } = computeCrossSectionEndpoints(center, v3(1, 0, 0), 1)
    expect(left.y).toBeCloseTo(1 + CROSS_SECTION_LINE_LIFT)
    expect(right.y).toBeCloseTo(1 + CROSS_SECTION_LINE_LIFT)
  })
})

// ---------------------------------------------------------------------------
// estimateTrackHalfWidth
// ---------------------------------------------------------------------------

describe('trackBorders: estimateTrackHalfWidth', () => {
  it('falls back when centerline has fewer than 2 points', () => {
    expect(estimateTrackHalfWidth([{ x: 0, y: 0, z: 0 }], [cone(0, 2)])).toBe(
      FALLBACK_TRACK_HALF_WIDTH_M,
    )
  })

  it('falls back when fewer than 3 cones are provided', () => {
    const cl = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ]
    expect(estimateTrackHalfWidth(cl, [cone(5, 2), cone(3, 2)])).toBe(FALLBACK_TRACK_HALF_WIDTH_M)
  })

  it('returns the median perpendicular distance to the centerline', () => {
    // Straight ENU centerline along x-axis; cones offset by 2 m in +y (north)
    const cl = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ]
    const cones: ConeDatum[] = [cone(2, 2), cone(5, 2), cone(8, 2)]
    const hw = estimateTrackHalfWidth(cl, cones)
    expect(hw).toBeCloseTo(2, 1)
  })

  it('returns the median (not mean) when distances vary', () => {
    const cl = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ]
    // Distances: 1, 2, 3 → median = 2
    const cones: ConeDatum[] = [cone(2, 1), cone(5, 2), cone(8, 3)]
    const hw = estimateTrackHalfWidth(cl, cones)
    expect(hw).toBeCloseTo(2, 1)
  })
})
