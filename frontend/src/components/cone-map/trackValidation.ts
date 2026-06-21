import type { ConeData, TrackPoint } from './types'

const LEFT_CONE_COLOR = 2 // blue
const RIGHT_CONE_COLOR = 1 // yellow

type Point = { x: number; y: number }

function segmentsCross(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const cross = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const d1 = cross(p3, p4, p1)
  const d2 = cross(p3, p4, p2)
  const d3 = cross(p1, p2, p3)
  const d4 = cross(p1, p2, p4)
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  )
}

function boundaryFromCones(cones: ConeData[], track: TrackPoint[]): Point[] {
  return cones
    .map((cone) => {
      let order = 0
      let bestDist = Number.POSITIVE_INFINITY
      track.forEach((point, index) => {
        const dx = point.x - cone.x
        const dy = point.y - cone.y
        const dist = dx * dx + dy * dy
        if (dist < bestDist) {
          bestDist = dist
          order = index
        }
      })
      return { x: cone.x, y: cone.y, order }
    })
    .sort((a, b) => a.order - b.order)
    .map(({ x, y }) => ({ x, y }))
}

function polylineSegments(points: Point[]): [Point, Point][] {
  const segments: [Point, Point][] = []
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push([points[i], points[i + 1]])
  }
  return segments
}

// True when the track centerline crosses either cone boundary line.
export function trackCrossesConeBoundary(track: TrackPoint[], cones: ConeData[]): boolean {
  if (track.length < 2) return false

  const left = boundaryFromCones(
    cones.filter((cone) => cone.color === LEFT_CONE_COLOR),
    track,
  )
  const right = boundaryFromCones(
    cones.filter((cone) => cone.color === RIGHT_CONE_COLOR),
    track,
  )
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
