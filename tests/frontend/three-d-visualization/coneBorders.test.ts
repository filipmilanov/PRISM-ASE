import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  buildConeBoundaryModel,
  crossSectionAtS,
  extractOutlines,
} from '@/components/three-d-visualization/coneBorders'
import type { ConeDatum } from '@/components/three-d-visualization/ConeModels'
import { FS_CONE_COLOR_BLUE, FS_CONE_COLOR_YELLOW } from '@/constants'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// ENU Vec3 point on the XY plane.
const enu = (x: number, y: number) => ({ x, y, z: 0 })

// Build a ConeDatum in ENU, using startingPosition (used by buildConeBoundaryModel).
const cone = (x: number, y: number, color: number): ConeDatum => ({
  position: enu(x, y),
  startingPosition: enu(x, y),
  orientation: { x: 0, y: 0, z: 0, w: 1 },
  color,
})

// N ENU points on a circle of radius r in the XY plane.
function circlePoints(r: number, n: number) {
  return Array.from({ length: n }, (_, k) => {
    const θ = (2 * Math.PI * k) / n
    return enu(r * Math.cos(θ), r * Math.sin(θ))
  })
}

// N cones on a circle of radius r, all the same color.
function circleCones(r: number, n: number, color: number): ConeDatum[] {
  return Array.from({ length: n }, (_, k) => {
    const θ = (2 * Math.PI * k) / n
    return cone(r * Math.cos(θ), r * Math.sin(θ), color)
  })
}

// ---------------------------------------------------------------------------
// buildConeBoundaryModel — null cases
// ---------------------------------------------------------------------------

describe('coneBorders: buildConeBoundaryModel — null cases', () => {
  it('returns null when centerline has fewer than 2 points', () => {
    const cones = [...circleCones(0.7, 4, FS_CONE_COLOR_BLUE), ...circleCones(1.3, 4, FS_CONE_COLOR_YELLOW)]
    expect(buildConeBoundaryModel([enu(0, 0)], cones)).toBeNull()
  })

  it('returns null when total cone count is fewer than 3', () => {
    const cl = circlePoints(1, 8)
    expect(buildConeBoundaryModel(cl, [cone(0, 0.7, FS_CONE_COLOR_BLUE), cone(0, 1.3, FS_CONE_COLOR_YELLOW)])).toBeNull()
  })

  it('returns null when one side has fewer than 3 cones', () => {
    // Only 2 blue cones — not enough for one side
    const cl = circlePoints(1, 8)
    const cones: ConeDatum[] = [
      ...circleCones(0.7, 2, FS_CONE_COLOR_BLUE),
      ...circleCones(1.3, 4, FS_CONE_COLOR_YELLOW),
    ]
    expect(buildConeBoundaryModel(cl, cones)).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// buildConeBoundaryModel — valid case
// ---------------------------------------------------------------------------

describe('coneBorders: buildConeBoundaryModel — valid circular layout', () => {
  // Unit-circle centerline; inner (blue) r=0.7, outer (yellow) r=1.3
  const cl = circlePoints(1, 12)
  const cones: ConeDatum[] = [
    ...circleCones(0.7, 8, FS_CONE_COLOR_BLUE),
    ...circleCones(1.3, 8, FS_CONE_COLOR_YELLOW),
  ]

  it('returns a non-null model', () => {
    expect(buildConeBoundaryModel(cl, cones)).not.toBeNull()
  })

  it('produces non-empty point arrays for both sides', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    expect(model.left.points.length).toBeGreaterThan(0)
    expect(model.right.points.length).toBeGreaterThan(0)
  })

  it('left and right sAtVertex arrays are the same length as the point arrays', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    expect(model.left.sAtVertex.length).toBe(model.left.points.length)
    expect(model.right.sAtVertex.length).toBe(model.right.points.length)
  })

  it('left (blue) boundary is closer to the centerline than the right (yellow) boundary', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    // In three.js: centerline maps to a unit circle in XZ; inner r≈0.7, outer r≈1.3
    const avgLeftR = model.left.points.reduce((sum, p) => sum + Math.sqrt(p.x * p.x + p.z * p.z), 0) / model.left.points.length
    const avgRightR = model.right.points.reduce((sum, p) => sum + Math.sqrt(p.x * p.x + p.z * p.z), 0) / model.right.points.length
    expect(avgLeftR).toBeLessThan(avgRightR)
  })
})

// ---------------------------------------------------------------------------
// extractOutlines
// ---------------------------------------------------------------------------

describe('coneBorders: extractOutlines', () => {
  it('returns the same point arrays that are on the model (no copy)', () => {
    const cl = circlePoints(1, 12)
    const cones: ConeDatum[] = [
      ...circleCones(0.7, 8, FS_CONE_COLOR_BLUE),
      ...circleCones(1.3, 8, FS_CONE_COLOR_YELLOW),
    ]
    const model = buildConeBoundaryModel(cl, cones)!
    const { leftBorder, rightBorder } = extractOutlines(model)
    expect(leftBorder).toBe(model.left.points)
    expect(rightBorder).toBe(model.right.points)
  })
})

// ---------------------------------------------------------------------------
// crossSectionAtS
// ---------------------------------------------------------------------------

describe('coneBorders: crossSectionAtS', () => {
  const cl = circlePoints(1, 12)
  const cones: ConeDatum[] = [
    ...circleCones(0.7, 8, FS_CONE_COLOR_BLUE),
    ...circleCones(1.3, 8, FS_CONE_COLOR_YELLOW),
  ]

  it('returns finite coordinates at s=0', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    const { left, right } = crossSectionAtS(model, 0)
    expect(Number.isFinite(left.x) && Number.isFinite(left.z)).toBe(true)
    expect(Number.isFinite(right.x) && Number.isFinite(right.z)).toBe(true)
  })

  it('returns finite coordinates at s=0.5', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    const { left, right } = crossSectionAtS(model, 0.5)
    expect(Number.isFinite(left.x) && Number.isFinite(left.z)).toBe(true)
    expect(Number.isFinite(right.x) && Number.isFinite(right.z)).toBe(true)
  })

  it('wraps s values outside [0,1) gracefully', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    const at0 = crossSectionAtS(model, 0)
    const at1 = crossSectionAtS(model, 1)
    // s=1 wraps to s=0, so they should give the same result
    expect(at1.left.x).toBeCloseTo(at0.left.x, 3)
    expect(at1.right.x).toBeCloseTo(at0.right.x, 3)
  })

  it('left boundary is inside (smaller radius) compared to right at any s', () => {
    const model = buildConeBoundaryModel(cl, cones)!
    for (const s of [0, 0.25, 0.5, 0.75]) {
      const { left, right } = crossSectionAtS(model, s)
      const rLeft = Math.sqrt(left.x * left.x + left.z * left.z)
      const rRight = Math.sqrt(right.x * right.x + right.z * right.z)
      expect(rLeft).toBeLessThan(rRight)
    }
  })
})
