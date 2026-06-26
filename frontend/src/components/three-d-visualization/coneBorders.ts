import * as THREE from 'three'
import { enuPositionToThree } from './coords'
import type { ConeDatum } from './ConeModels'
import type { Vec3 } from '../../zenoh/types'
import {
  closestPointOnPolyline,
  computeCumulativeLengths,
  normalizeClosestResult,
  createClosedLoopPoints,
} from './trackBorders'
import {
  CROSS_SECTION_LINE_LIFT,
  FS_CONE_COLOR_BLUE,
  FS_CONE_COLOR_YELLOW,
  GEOMETRY_ARC_LENGTH_EPSILON,
  GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ,
} from '../../constants'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ConeBoundarySide {
  /** Dense polyline vertices in three.js space, one full loop. */
  points: THREE.Vector3[]
  /** Parallel array: centerline normalized arc-length s ∈ [0,1) for each vertex.
   *  Monotonic with exactly one wrap. */
  sAtVertex: number[]
}

export interface ConeBoundaryModel {
  left: ConeBoundarySide
  right: ConeBoundarySide
}

// ---------------------------------------------------------------------------
// Reusable temp vectors (match the trackBorders.ts pattern)
// ---------------------------------------------------------------------------

const _tmpV1 = new THREE.Vector3()

// ---------------------------------------------------------------------------
// buildConeBoundaryModel
// ---------------------------------------------------------------------------

/**
 * Build a cone-derived boundary model for both track sides.
 *
 * The centerline is used ONLY to order cones by arc-length; every output vertex
 * is a cone position. Returns `null` when fewer than 3 cones exist per side
 * (callers fall back to the centerline-offset path).
 */
export function buildConeBoundaryModel(
  centerline: Vec3[],
  cones: ConeDatum[],
): ConeBoundaryModel | null {
  if (centerline.length < 2 || cones.length < 3) return null

  // Convert and close centerline for projection.
  const threeCL = createClosedLoopPoints(centerline.map((p) => enuPositionToThree(p)))
  const cumulativeLengths = computeCumulativeLengths(threeCL)
  const totalLength = cumulativeLengths[cumulativeLengths.length - 1]
  if (totalLength < GEOMETRY_ARC_LENGTH_EPSILON) return null

  const left = buildSide(threeCL, cumulativeLengths, totalLength, cones, FS_CONE_COLOR_BLUE)
  const right = buildSide(threeCL, cumulativeLengths, totalLength, cones, FS_CONE_COLOR_YELLOW)

  if (!left || !right) return null
  return { left, right }
}

// ---------------------------------------------------------------------------
// buildSide — process one color side
// ---------------------------------------------------------------------------

interface ConeWithS {
  point: THREE.Vector3
  s: number
}

function buildSide(
  closedCL: THREE.Vector3[],
  cumulativeLengths: number[],
  totalLength: number,
  cones: ConeDatum[],
  color: number,
): ConeBoundarySide | null {
  // Filter and convert to three.js using startingPosition (static, not live physics).
  const filtered: ConeWithS[] = []
  for (const cone of cones) {
    if (cone.color !== color) continue
    const sp = cone.startingPosition
    if (!Number.isFinite(sp.x) || !Number.isFinite(sp.y)) continue
    filtered.push({ point: enuPositionToThree(sp), s: 0 })
  }

  if (filtered.length < 3) return null

  // Project each cone onto the closed centerline to get its normalized s.
  for (const c of filtered) {
    const closest = closestPointOnPolyline(closedCL, c.point)
    if (!closest) {
      c.s = 0
      continue
    }
    c.s = normalizeClosestResult(cumulativeLengths, totalLength, closest)
  }

  // Sort ascending by s.
  filtered.sort((a, b) => a.s - b.s)

  // Rotate so the largest s-gap (the start/finish seam) is at the array ends.
  rotateToLargestGap(filtered)

  // Build closed centripetal Catmull-Rom spline. Do NOT pre-close by appending
  // the first cone — closed=true handles the loop without a zero-length kink.
  const controls = filtered.map((c) => c.point)

  // Validate: all control points must not be coincident.
  let allCoincident = true
  for (let i = 1; i < controls.length && allCoincident; i++) {
    if (controls[i].distanceToSquared(controls[0]) > GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ) {
      allCoincident = false
    }
  }
  if (allCoincident) return null

  const curve = new THREE.CatmullRomCurve3(controls, true, 'centripetal', 0.5)
  const sampleCount = Math.max(filtered.length * 8, 64)
  const densePoints = curve.getPoints(sampleCount)

  // Project each dense vertex onto the closed centerline to get its true
  // arc-length s. This is more accurate than estimating s from the curve
  // parameter u (which is non-uniform for centripetal CatmullRom) and
  // robust regardless of how many points `getPoints` returns.
  const sAtVertex: number[] = []
  const points: THREE.Vector3[] = []

  for (const pt of densePoints) {
    const closest = closestPointOnPolyline(closedCL, pt)
    const sVal = closest ? normalizeClosestResult(cumulativeLengths, totalLength, closest) : 0
    points.push(pt.clone())
    sAtVertex.push(sVal)
  }

  return { points, sAtVertex }
}

// ---------------------------------------------------------------------------
// rotateToLargestGap — place the start/finish seam at the array boundaries
// ---------------------------------------------------------------------------

function rotateToLargestGap(sorted: ConeWithS[]): void {
  const K = sorted.length

  // Find the largest gap between consecutive s values (including wrap-around).
  let maxGap = -1
  let maxGapEnd = 0

  for (let i = 0; i < K; i++) {
    const sCurr = sorted[i].s
    const sNext = sorted[(i + 1) % K].s
    const gap = i === K - 1 ? sNext + 1 - sCurr : sNext - sCurr // handle wrap
    if (gap > maxGap) {
      maxGap = gap
      maxGapEnd = (i + 1) % K // the cone AFTER the gap
    }
  }

  // Only rotate if the largest gap isn't already at the wrap (between last and first).
  if (maxGapEnd !== 0) {
    const rotated = sorted.splice(maxGapEnd)
    sorted.unshift(...rotated)
  }

  // Normalize s values to [0, 1) after rotation (first cone's s becomes 0).
  const s0 = sorted[0].s
  for (const c of sorted) {
    c.s = c.s - s0 + (c.s < s0 ? 1 : 0)
  }
}

// ---------------------------------------------------------------------------
// crossSectionAtS
// ---------------------------------------------------------------------------

/**
 * Query the model for left & right boundary points at a given centerline
 * normalized arc-length s ∈ [0, 1]. The returned points include
 * `CROSS_SECTION_LINE_LIFT` in Y so shading and seam edges float above the
 * ground plane (matching the existing `computeCrossSectionEndpoints` behavior).
 */
export function crossSectionAtS(
  model: ConeBoundaryModel,
  s: number,
): { left: THREE.Vector3; right: THREE.Vector3 } {
  const sClamped = ((s % 1) + 1) % 1 // wrap to [0, 1)
  const left = lerpSideAtS(model.left, sClamped)
  const right = lerpSideAtS(model.right, sClamped)
  return { left, right }
}

function lerpSideAtS(side: ConeBoundarySide, s: number): THREE.Vector3 {
  const { points, sAtVertex } = side
  if (sAtVertex.length < 2) {
    return points[0].clone().add(_tmpV1.set(0, CROSS_SECTION_LINE_LIFT, 0))
  }

  // Find the true wrap: a *large* drop in s (from near 1 down to near 0).
  // Small non-monotonic steps are floating-point noise from the centerline
  // projection and must not be treated as wraps.
  let wrapIdx = -1
  for (let i = 0; i < sAtVertex.length - 1; i++) {
    if (sAtVertex[i + 1] < sAtVertex[i] && sAtVertex[i] - sAtVertex[i + 1] > 0.5) {
      wrapIdx = i
      break
    }
  }

  // Build an unrolled query key: if s is before the first vertex but the array
  // wraps, push s past the wrap.
  let queryS = s
  if (wrapIdx >= 0 && s < sAtVertex[0]) {
    queryS = s + 1
  }

  // Binary search for the bracketing interval.
  let lo = 0
  let hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    const sMid = wrapIdx >= 0 && mid > wrapIdx ? sAtVertex[mid] + 1 : sAtVertex[mid]
    if (queryS < sMid) {
      hi = mid
    } else {
      lo = mid
    }
  }

  // Get the bracketing s values (unwrapped for the hi side if needed).
  const sLo = wrapIdx >= 0 && lo > wrapIdx ? sAtVertex[lo] + 1 : sAtVertex[lo]
  let sHi = wrapIdx >= 0 && hi > wrapIdx ? sAtVertex[hi] + 1 : sAtVertex[hi]
  if (sHi < sLo) sHi += 1

  const denom = sHi - sLo
  const t = denom > 1e-12 ? (queryS - sLo) / denom : 0.5

  // Lerp position and add the z-fighting lift.
  const pt = new THREE.Vector3().lerpVectors(points[lo], points[hi], t)
  pt.y += CROSS_SECTION_LINE_LIFT
  return pt
}

// ---------------------------------------------------------------------------
// extractOutlines
// ---------------------------------------------------------------------------

/**
 * Extract the left and right outline polylines for TrackLines rendering.
 * Returns the cone-height positions without extra Y lift (matches the existing
 * `computeTrackBordersInThree` behavior for border lines).
 */
export function extractOutlines(model: ConeBoundaryModel): {
  leftBorder: THREE.Vector3[]
  rightBorder: THREE.Vector3[]
} {
  return {
    leftBorder: model.left.points,
    rightBorder: model.right.points,
  }
}
