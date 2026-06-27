import type { ConeColor, ConeData, TrackPoint } from './types'
import {
  CONE_COLOR_BLUE,
  CONE_COLOR_ORANGE_BIG,
  CONE_COLOR_YELLOW,
  CONE_FOOTPRINT_RADIUS,
} from './ConeModels'

type Point = { x: number; y: number }

function segmentsCross(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const cross = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const d1 = cross(p3, p4, p1)
  const d2 = cross(p3, p4, p2)
  const d3 = cross(p1, p2, p3)
  const d4 = cross(p1, p2, p4)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

function tangentAt(track: TrackPoint[], i: number): Point {
  const prev = track[Math.max(0, i - 1)]
  const next = track[Math.min(track.length - 1, i + 1)]
  return { x: next.x - prev.x, y: next.y - prev.y }
}

type SidedCone = { x: number; y: number; index: number; along: number; side: number }

function sideCone(cone: ConeData, track: TrackPoint[]): SidedCone {
  let index = 0
  let bestDist = Number.POSITIVE_INFINITY
  for (let i = 0; i < track.length; i += 1) {
    const dx = track[i].x - cone.x
    const dy = track[i].y - cone.y
    const dist = dx * dx + dy * dy
    if (dist < bestDist) {
      bestDist = dist
      index = i
    }
  }
  const base = track[index]
  const t = tangentAt(track, index)
  const rx = cone.x - base.x
  const ry = cone.y - base.y
  const side = Math.sign(t.x * ry - t.y * rx)
  const along = t.x * rx + t.y * ry
  return { x: cone.x, y: cone.y, index, along, side: side === 0 ? 1 : side }
}

function buildWall(cones: SidedCone[]): Point[] {
  return [...cones]
    .sort((a, b) => a.index - b.index || a.along - b.along)
    .map(({ x, y }) => ({ x, y }))
}

function polylineSegments(points: Point[]): [Point, Point][] {
  const segments: [Point, Point][] = []
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push([points[i], points[i + 1]])
  }
  return segments
}

export function pointSegmentDistanceSq(p: Point, a: Point, b: Point): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const lenSq = abx * abx + aby * aby
  let t = lenSq > 0 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq : 0
  t = Math.max(0, Math.min(1, t))
  const cx = a.x + t * abx
  const cy = a.y + t * aby
  const dx = p.x - cx
  const dy = p.y - cy
  return dx * dx + dy * dy
}

export function wouldOverlapCone(
  cones: ConeData[],
  movingId: string,
  x: number,
  y: number,
): boolean {
  const moving = cones.find((cone) => cone.id === movingId)
  if (!moving) return false
  const movingRadius = CONE_FOOTPRINT_RADIUS[moving.color as ConeColor]
  for (const other of cones) {
    if (other.id === movingId) continue
    const minDistance = movingRadius + CONE_FOOTPRINT_RADIUS[other.color as ConeColor]
    if (Math.hypot(other.x - x, other.y - y) < minDistance) return true
  }
  return false
}

export function trackSelfIntersects(track: TrackPoint[]): boolean {
  if (track.length < 4) return false
  const segments: [Point, Point][] = track.map((point, index) => [
    point,
    track[(index + 1) % track.length],
  ])
  for (let i = 0; i < segments.length; i += 1) {
    for (let j = i + 1; j < segments.length; j += 1) {
      const adjacent = Math.abs(i - j) === 1 || (i === 0 && j === segments.length - 1)
      if (adjacent) continue
      const [a, b] = segments[i]
      const [c, d] = segments[j]
      if (segmentsCross(a, b, c, d)) return true
    }
  }
  return false
}

export function trackCrossesConeBoundary(track: TrackPoint[], cones: ConeData[]): boolean {
  if (track.length < 2 || cones.length === 0) return false

  const sided = cones.map((cone) => sideCone(cone, track))
  const left = buildWall(sided.filter((cone) => cone.side > 0))
  const right = buildWall(sided.filter((cone) => cone.side < 0))

  const boundarySegments = [...polylineSegments(left), ...polylineSegments(right)]
  if (boundarySegments.length === 0) return false

  const trackSegments = polylineSegments(track)
  for (const [a, b] of trackSegments) {
    for (const [c, d] of boundarySegments) {
      if (segmentsCross(a, b, c, d)) return true
    }
  }
  return false
}

export function trackTooCloseToCones(
  track: TrackPoint[],
  cones: ConeData[],
  carHalfWidth: number,
): boolean {
  if (track.length < 2 || cones.length === 0) return false
  const segments = polylineSegments(track)
  for (const cone of cones) {
    const clearance = carHalfWidth + CONE_FOOTPRINT_RADIUS[cone.color as ConeColor]
    const clearanceSq = clearance * clearance
    for (const [a, b] of segments) {
      if (pointSegmentDistanceSq(cone, a, b) < clearanceSq) return true
    }
  }
  return false
}

const BLUE_CONE_COLOR = CONE_COLOR_BLUE
const YELLOW_CONE_COLOR = CONE_COLOR_YELLOW
export const ORANGE_CONE_START_FINISH_MAX_DISTANCE_M = 3.0
export type ConeColorViolation = 'blueNotLeft' | 'yellowNotRight'

export function findConeColorViolation(
  track: TrackPoint[],
  cones: ConeData[],
): ConeColorViolation | null {
  if (track.length < 2 || cones.length === 0) return null

  for (const cone of cones) {
    if (cone.color === BLUE_CONE_COLOR) {
      const { side } = sideCone(cone, track)
      if (side < 0) return 'blueNotLeft'
    } else if (cone.color === YELLOW_CONE_COLOR) {
      const { side } = sideCone(cone, track)
      if (side > 0) return 'yellowNotRight'
    }
  }
  return null
}

export function getOrangeConesDistanceViolation(
  cones: ConeData[],
  maxDistanceM: number = ORANGE_CONE_START_FINISH_MAX_DISTANCE_M,
): string | null {
  const bigOranges = cones.filter((c) => c.color === CONE_COLOR_ORANGE_BIG)
  if (bigOranges.length < 2) return null

  const a = bigOranges[0]
  const b = bigOranges[bigOranges.length - 1]
  const maxDistSq = maxDistanceM * maxDistanceM

  for (const cone of bigOranges) {
    if (pointSegmentDistanceSq(cone, a, b) > maxDistSq) {
      return 'orangeNotOnStart'
    }
  }

  return null
}

export function getBigOrangeConeSidesViolation(
  cones: ConeData[],
  track: TrackPoint[],
): string | null {
  const bigOranges = cones.filter((c) => c.color === CONE_COLOR_ORANGE_BIG)
  if (bigOranges.length < 2) return 'notEnoughBigOrangeCones'
  if (track.length < 2) return null

  let hasLeft = false
  let hasRight = false

  for (const cone of bigOranges) {
    const { side } = sideCone(cone, track)
    if (side > 0) hasLeft = true
    if (side < 0) hasRight = true
    if (hasLeft && hasRight) return null
  }

  return 'bigOrangeConesMissingSide'
}

export type TrackValidationFailure =
  | 'trackHasLoop'
  | 'trackOutsideCones'
  | 'trackTooCloseToCones'
  | ConeColorViolation

export function getTrackValidationFailure(
  track: TrackPoint[],
  cones: ConeData[],
  carHalfWidth: number,
): TrackValidationFailure | null {
  if (trackSelfIntersects(track)) return 'trackHasLoop'
  if (trackCrossesConeBoundary(track, cones)) return 'trackOutsideCones'
  if (trackTooCloseToCones(track, cones, carHalfWidth)) return 'trackTooCloseToCones'
  return findConeColorViolation(track, cones)
}
