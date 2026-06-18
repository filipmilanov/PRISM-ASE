import * as THREE from 'three'
import { enuPositionToThree } from './coords'
import type { Vec3 } from '../../zenoh/types'
import type { ConeDatum } from './ConeModels'
import {
  CROSS_SECTION_LINE_LIFT,
  FALLBACK_TRACK_HALF_WIDTH_M,
  GEOMETRY_ARC_LENGTH_EPSILON,
  GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ,
  GEOMETRY_DIRECTION_EPSILON,
  GEOMETRY_DUPLICATE_POINT_EPSILON_SQ,
  GEOMETRY_INTERPOLATION_EPSILON,
  TRACK_CONE_OUTLIER_DISTANCE_M,
} from '../../constants'

// Track width estimation

/**
 * Estimate half the track width from the perpendicular distance of cones to the
 * centerline. Returns the median distance (meters). Falls back to 2.5 m
 * (standard FS Driverless half-width) when there isn't enough data.
 */
export function estimateTrackHalfWidth(centerline: Vec3[], cones: ConeDatum[]): number {
  if (centerline.length < 2 || cones.length < 3) return FALLBACK_HALF_WIDTH

  // Convert centerline to three.js once.
  const threeCL = createClosedLoopPoints(centerline.map((p) => enuPositionToThree(p)))

  const distances: number[] = []
  for (const cone of cones) {
    const p = enuPositionToThree(cone.position)
    let minDist = Infinity
    for (let i = 0; i < threeCL.length - 1; i++) {
      const d = pointToSegmentDistance(p, threeCL[i], threeCL[i + 1])
      if (d < minDist) minDist = d
    }
    // Outlier rejection: cones far from the centerline are
    // probably not track-border markers.
    if (minDist <= TRACK_CONE_OUTLIER_DISTANCE_M) {
      distances.push(minDist)
    }
  }

  if (distances.length < 3) return FALLBACK_HALF_WIDTH
  return median(distances)
}

const FALLBACK_HALF_WIDTH = FALLBACK_TRACK_HALF_WIDTH_M

// Closed-loop helpers

export function createClosedLoopPoints(points: THREE.Vector3[]): THREE.Vector3[] {
  if (points.length < 2) return points

  const first = points[0]
  const last = points[points.length - 1]
  if (first.distanceToSquared(last) <= GEOMETRY_DUPLICATE_POINT_EPSILON_SQ) {
    return points
  }

  return [...points, first.clone()]
}

// Point-to-segment distance

function pointToSegmentDistance(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = _tmpV1.copy(b).sub(a)
  const abLenSq = ab.lengthSq()
  if (abLenSq < GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ) return p.distanceTo(a)

  const ap = _tmpV2.copy(p).sub(a)
  const t = ap.dot(ab) / abLenSq
  const clamped = Math.max(0, Math.min(1, t))
  const closest = _tmpV1.multiplyScalar(clamped).add(a)
  return p.distanceTo(closest)
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// Track border computation

/**
 * Given centerline points in three.js space and a half-width (meters), compute
 * left and right border polylines. The left border is offset in the direction
 * of the left perpendicular (cross(up, forward)), the right border in the
 * opposite direction.
 */
export function computeTrackBordersInThree(
  threePoints: THREE.Vector3[],
  halfWidth: number,
): { leftBorder: THREE.Vector3[]; rightBorder: THREE.Vector3[] } {
  const n = threePoints.length
  const leftBorder: THREE.Vector3[] = []
  const rightBorder: THREE.Vector3[] = []

  for (let i = 0; i < n; i++) {
    const dir = _tmpV1

    if (n === 1) {
      // Cannot determine a direction from a single point.
      dir.set(1, 0, 0)
    } else if (i === 0) {
      dir.copy(threePoints[1]).sub(threePoints[0])
    } else if (i === n - 1) {
      dir.copy(threePoints[n - 1]).sub(threePoints[n - 2])
    } else {
      dir.copy(threePoints[i + 1]).sub(threePoints[i - 1])
    }

    // Project to XZ plane (three.js Y-up).
    dir.y = 0
    if (dir.length() < GEOMETRY_DIRECTION_EPSILON) {
      // Degenerate: duplicate points: offset in an arbitrary direction.
      dir.set(1, 0, 0)
    }
    dir.normalize()

    // Left perpendicular = cross(world-up, forward) = (-forward.z, 0, forward.x)
    const perpX = -dir.z
    const perpZ = dir.x

    const p = threePoints[i]
    leftBorder.push(new THREE.Vector3(p.x + perpX * halfWidth, p.y, p.z + perpZ * halfWidth))
    rightBorder.push(new THREE.Vector3(p.x - perpX * halfWidth, p.y, p.z - perpZ * halfWidth))
  }

  return { leftBorder, rightBorder }
}

// Polyline helpers

/** Result of a closest-point-on-polyline search. */
export interface ClosestPointResult {
  /** Index of the first point of the segment (0-based). */
  index: number
  /** Interpolation parameter along the segment [0, 1]. */
  t: number
  /** The closest point on the polyline (new Vector3). */
  point: THREE.Vector3
}

/**
 * Find the closest point on a polyline to a test point. Returns the segment
 * index, interpolation parameter, and the closest point itself. Returns null
 * if the polyline has fewer than 2 points.
 */
export function closestPointOnPolyline(
  threePoints: THREE.Vector3[],
  testPoint: THREE.Vector3,
): ClosestPointResult | null {
  if (threePoints.length < 2) return null

  let bestDist = Infinity
  let bestIndex = 0
  let bestT = 0
  const bestPoint = _tmpBestPoint

  for (let i = 0; i < threePoints.length - 1; i++) {
    const a = threePoints[i]
    const b = threePoints[i + 1]
    const ab = _tmpV3.copy(b).sub(a)
    const abLenSq = ab.lengthSq()
    if (abLenSq < GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ) continue

    const ap = _tmpV4.copy(testPoint).sub(a)
    const tRaw = ap.dot(ab) / abLenSq
    const t = Math.max(0, Math.min(1, tRaw))
    const closest = _tmpV3.multiplyScalar(t).add(a)
    const dist = testPoint.distanceToSquared(closest)
    if (dist < bestDist) {
      bestDist = dist
      bestIndex = i
      bestT = t
      bestPoint.copy(closest)
    }
  }

  if (!Number.isFinite(bestDist)) return null

  return { index: bestIndex, t: bestT, point: bestPoint }
}

/**
 * Test whether a 3D point lies inside the track polygon formed by the left and
 * right borders. Uses the ray-casting algorithm in the XZ plane (three.js Y-up).
 * The polygon is: leftBorder (forward) + rightBorder (reversed).
 */
export function isPointInsideTrack(
  leftBorder: THREE.Vector3[],
  rightBorder: THREE.Vector3[],
  testPoint: THREE.Vector3,
): boolean {
  const n = leftBorder.length
  if (n < 2 || rightBorder.length < 2) return false

  // Build polygon: left border forward, right border reversed.
  const poly: THREE.Vector3[] = []
  for (let i = 0; i < n; i++) poly.push(leftBorder[i])
  for (let i = rightBorder.length - 1; i >= 0; i--) poly.push(rightBorder[i])

  return pointInPolygonXZ(poly, testPoint)
}

/** Ray-casting point-in-polygon test in the XZ plane. */
function pointInPolygonXZ(polygon: THREE.Vector3[], p: THREE.Vector3): boolean {
  const m = polygon.length
  if (m < 3) return false

  const px = p.x
  const pz = p.z
  let inside = false

  for (let i = 0, j = m - 1; i < m; j = i++) {
    const xi = polygon[i].x
    const zi = polygon[i].z
    const xj = polygon[j].x
    const zj = polygon[j].z

    // Does the edge straddle the horizontal line at pz?
    if (zi < pz !== zj < pz) {
      // Compute x-intersection of the edge with the horizontal line.
      const xIntersect = xi + ((pz - zi) * (xj - xi)) / (zj - zi)
      if (xIntersect > px) {
        inside = !inside
      }
    }
  }

  return inside
}

// Centerline arc-length utilities

/**
 * Compute cumulative arc lengths along a polyline.
 * Returns array where result[i] = sum of segment lengths from point 0 to point i.
 * result[0] = 0, result[last] = total arc length.
 * Returns empty array if fewer than 2 points.
 */
export function computeCumulativeLengths(points: THREE.Vector3[]): number[] {
  if (points.length < 2) return []
  const result = [0]
  let acc = 0
  for (let i = 1; i < points.length; i++) {
    acc += points[i].distanceTo(points[i - 1])
    result.push(acc)
  }
  return result
}

/**
 * Convert a closest-point-on-polyline result to a normalized arc-length
 * position s ∈ [0, 1] along the centerline.
 */
export function normalizeClosestResult(
  cumulativeLengths: number[],
  totalLength: number,
  closest: ClosestPointResult,
): number {
  if (totalLength < GEOMETRY_ARC_LENGTH_EPSILON) return 0
  const segLen = cumulativeLengths[closest.index + 1] - cumulativeLengths[closest.index]
  const physLen = cumulativeLengths[closest.index] + closest.t * segLen
  return Math.max(0, Math.min(1, physLen / totalLength))
}

/** Result of getPointAndDirectionAtS. */
export interface PointAtS {
  point: THREE.Vector3
  /** Index of the left segment endpoint (0 ≤ index < points.length - 1). */
  index: number
  /** Interpolation parameter along the segment [0, 1]. */
  t: number
  /** Forward direction along the centerline (XZ-projected, normalized). */
  direction: THREE.Vector3
}

/**
 * Given a normalized position s ∈ [0, 1] and pre-computed cumulative lengths,
 * return the interpolated point on the centerline and the forward direction.
 * Returns null if fewer than 2 points. s is clamped to [0, 1].
 */
export function getPointAndDirectionAtS(
  points: THREE.Vector3[],
  cumulativeLengths: number[],
  totalLength: number,
  s: number,
): PointAtS | null {
  if (points.length < 2 || cumulativeLengths.length < 2) return null

  const target = Math.max(0, Math.min(1, s)) * totalLength

  // Binary search on cumulativeLengths.
  let lo = 0
  let hi = cumulativeLengths.length - 1
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1
    if (cumulativeLengths[mid] <= target) lo = mid
    else hi = mid
  }

  const segLen = cumulativeLengths[lo + 1] - cumulativeLengths[lo]
  const t = segLen > GEOMETRY_INTERPOLATION_EPSILON ? (target - cumulativeLengths[lo]) / segLen : 0
  const tClamped = Math.max(0, Math.min(1, t))

  const point = new THREE.Vector3().lerpVectors(points[lo], points[lo + 1], tClamped)

  const direction = _tmpVDir.copy(points[lo + 1]).sub(points[lo])
  direction.y = 0
  if (direction.length() < GEOMETRY_DIRECTION_EPSILON) direction.set(1, 0, 0)
  else direction.normalize()

  return { point, index: lo, t: tClamped, direction }
}

/**
 * Compute the left and right endpoints of a cross-section line through a
 * centerline point, perpendicular to the forward direction, offset by
 * ±halfWidth. A slight Y offset prevents z-fighting with other lines.
 */
export function computeCrossSectionEndpoints(
  centerlinePoint: THREE.Vector3,
  direction: THREE.Vector3,
  halfWidth: number,
): { left: THREE.Vector3; right: THREE.Vector3 } {
  // Cross(Y-up, forward) → left perpendicular in XZ plane.
  const perpX = -direction.z
  const perpZ = direction.x

  const y = centerlinePoint.y + CROSS_SECTION_LINE_LIFT
  const left = new THREE.Vector3(
    centerlinePoint.x + perpX * halfWidth,
    y,
    centerlinePoint.z + perpZ * halfWidth,
  )
  const right = new THREE.Vector3(
    centerlinePoint.x - perpX * halfWidth,
    y,
    centerlinePoint.z - perpZ * halfWidth,
  )
  return { left, right }
}

// Reusable temp vectors to avoid per-call allocations.
const _tmpV1 = new THREE.Vector3()
const _tmpV2 = new THREE.Vector3()
const _tmpV3 = new THREE.Vector3()
const _tmpV4 = new THREE.Vector3()
const _tmpVDir = new THREE.Vector3()
// Shared output for closestPointOnPolyline — safe because the function is called once
// per frame from EditorCrossSection.useFrame and the result is consumed immediately.
const _tmpBestPoint = new THREE.Vector3()
