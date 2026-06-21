// Track segmentation data model

import { MIN_SEGMENT_LENGTH_M, SEGMENT_NAME_ZERO_PAD_WIDTH } from '../../constants'

export { MAX_SEGMENT_LABEL_DISPLAY_LENGTH } from '../../constants'

/**
 * Format a segment counter into a zero-padded name: segment_001, segment_002, etc.
 * The raw name is used as a backend key — never change this format.
 */
export function formatSegmentName(counter: number): string {
  return `segment_${String(counter).padStart(SEGMENT_NAME_ZERO_PAD_WIDTH, '0')}`
}

/**
 * Human-readable display label for a segment name.
 * - Underscores → spaces
 * - Leading zeros stripped from embedded numbers (segment_001 → "Segment 1")
 * - First letter capitalised
 */
export function displaySegmentName(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/\b(\d+)\b/g, (m) => String(parseInt(m, 10)))
    .replace(/^\w/, (c) => c.toUpperCase())
}

/** A track segment defined by normalized centerline positions [s0, s1]. */
export interface TrackSegment {
  s0: number
  s1: number
}

export type SplitBoundary = number

/** Initial state: no explicit user-created segment boundaries. */
export function createInitialBoundaries(): SplitBoundary[] {
  return []
}

/**
 * Derive circular track segments from explicit user-created boundaries.
 * A closed loop needs at least two boundaries before it can be divided.
 */
export function deriveSegments(boundaries: SplitBoundary[]): TrackSegment[] {
  const sorted = normalizeBoundaries(boundaries)
  if (sorted.length < 2) return [{ s0: 0, s1: 1 }]

  const segments: TrackSegment[] = []
  for (let i = 0; i < sorted.length; i++) {
    segments.push({
      s0: sorted[i],
      s1: sorted[(i + 1) % sorted.length],
    })
  }
  return segments
}

/** Length of a segment in meters. Handles wrap-around (s0 > s1). */
export function segmentLengthMeters(seg: TrackSegment, totalLength: number): number {
  if (seg.s0 <= seg.s1) {
    return (seg.s1 - seg.s0) * totalLength
  }
  return (1 - seg.s0 + seg.s1) * totalLength
}

/**
 * Find which segment contains the normalized position s.
 * Handles wrap-around segments where s0 > s1.
 * Returns null if no segment contains s.
 */
export function findSegmentContaining(
  segments: TrackSegment[],
  s: number,
): { index: number; segment: TrackSegment } | null {
  if (s < 0 || s > 1) return null
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]
    const inside = seg.s0 <= seg.s1 ? s >= seg.s0 && s <= seg.s1 : s >= seg.s0 || s <= seg.s1
    if (inside) {
      return { index: i, segment: seg }
    }
  }
  return null
}

/**
 * Check whether splitting the segment at s would produce two segments each
 * at least MIN_SEGMENT_LENGTH_M meters long. Handles wrap-around segments.
 */
export function isSplitValid(segment: TrackSegment, s: number, totalLength: number): boolean {
  const segLen = segmentLengthMeters(segment, totalLength)

  // Distance along the track from s0 to s, handling wrap-around.
  const distFromS0 =
    s >= segment.s0 ? (s - segment.s0) * totalLength : (s + 1 - segment.s0) * totalLength

  const distToS1 = segLen - distFromS0
  return distFromS0 >= MIN_SEGMENT_LENGTH_M && distToS1 >= MIN_SEGMENT_LENGTH_M
}

/**
 * Check whether a new explicit boundary can be added. The start-finish line is
 * never implicit; if s=0 is present here, it came from a user click.
 */
export function canAddSplitBoundary(
  boundaries: SplitBoundary[],
  s: number,
  totalLength: number,
): boolean {
  if (totalLength < MIN_SEGMENT_LENGTH_M * 2) return false

  const normalizedS = normalizeBoundary(s)
  const sorted = normalizeBoundaries(boundaries)
  if (sorted.length === 0) return true

  const minNormalizedDistance = MIN_SEGMENT_LENGTH_M / totalLength

  if (sorted.some((boundary) => circularDistance(boundary, normalizedS) < minNormalizedDistance)) {
    return false
  }

  if (sorted.length === 1) {
    const forward = forwardDistance(sorted[0], normalizedS)
    const backward = 1 - forward
    return (
      forward * totalLength >= MIN_SEGMENT_LENGTH_M &&
      backward * totalLength >= MIN_SEGMENT_LENGTH_M
    )
  }

  const insertAt = sorted.findIndex((boundary) => boundary > normalizedS)
  const nextIndex = insertAt === -1 ? 0 : insertAt
  const prevIndex = insertAt === -1 || insertAt === 0 ? sorted.length - 1 : insertAt - 1
  const prev = sorted[prevIndex]
  const next = sorted[nextIndex]

  return (
    forwardDistance(prev, normalizedS) * totalLength >= MIN_SEGMENT_LENGTH_M &&
    forwardDistance(normalizedS, next) * totalLength >= MIN_SEGMENT_LENGTH_M
  )
}

export function addSplitBoundary(
  boundaries: SplitBoundary[],
  s: number,
  totalLength: number,
): SplitBoundary[] {
  if (!canAddSplitBoundary(boundaries, s, totalLength)) return boundaries
  return normalizeBoundaries([...boundaries, normalizeBoundary(s)])
}

/**
 * Find the index (in the sorted boundary array) of the existing boundary closest
 * to the normalized position s. Returns null when there are no boundaries.
 */
export function findClosestBoundaryIndex(boundaries: SplitBoundary[], s: number): number | null {
  const sorted = normalizeBoundaries(boundaries)
  if (sorted.length === 0) return null
  const normalizedS = normalizeBoundary(s)
  let minDist = Infinity
  let closestIndex = 0
  for (let i = 0; i < sorted.length; i++) {
    const dist = circularDistance(normalizedS, sorted[i])
    if (dist < minDist) {
      minDist = dist
      closestIndex = i
    }
  }
  return closestIndex
}

/**
 * Find the existing boundary value closest to the normalized position s.
 * Returns null when there are no boundaries.
 */
export function findClosestBoundary(boundaries: SplitBoundary[], s: number): SplitBoundary | null {
  const sorted = normalizeBoundaries(boundaries)
  if (sorted.length === 0) return null
  const normalizedS = normalizeBoundary(s)
  let minDist = Infinity
  let closestBoundary = sorted[0]
  for (let i = 0; i < sorted.length; i++) {
    const dist = circularDistance(normalizedS, sorted[i])
    if (dist < minDist) {
      minDist = dist
      closestBoundary = sorted[i]
    }
  }
  return closestBoundary
}

/**
 * Remove a single boundary at the given index in the sorted boundary array.
 * This joins the two segments adjacent to that seam into one.
 */
export function removeSingleBoundary(boundaries: SplitBoundary[], index: number): SplitBoundary[] {
  const sorted = normalizeBoundaries(boundaries)
  if (sorted.length === 0) return []
  const actualIndex = ((index % sorted.length) + sorted.length) % sorted.length
  return sorted.filter((_, i) => i !== actualIndex)
}

/** Return explicit boundary positions where seam lines should be drawn. */
export function getSeamBoundaries(boundaries: SplitBoundary[]): SplitBoundary[] {
  return normalizeBoundaries(boundaries)
}

function normalizeBoundaries(boundaries: SplitBoundary[]): SplitBoundary[] {
  return boundaries.map(normalizeBoundary).sort((a, b) => a - b)
}

function normalizeBoundary(s: number): SplitBoundary {
  if (!Number.isFinite(s)) return 0
  if (s <= 0) return 0
  if (s >= 1) return 0
  return s
}

function forwardDistance(from: number, to: number): number {
  return to >= from ? to - from : 1 - from + to
}

function circularDistance(a: number, b: number): number {
  const forward = forwardDistance(a, b)
  return Math.min(forward, 1 - forward)
}
