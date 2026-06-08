/**
 * Curvature-based sector detection for Formula Student tracks.
 * Three sector types: straight, corner, hairpin.
 */

export type SectorType = 'straight' | 'corner' | 'hairpin'

export interface TrackPoint {
  x: number
  y: number
  z?: number
}

export interface Sector {
  id: number
  type: SectorType
  startIndex: number
  endIndex: number
  avgCurvature: number
}

export interface DetectSectorsOptions {
  /** Below this = straight. Default: 0.05 */
  straightThreshold?: number
  /** Above this = hairpin. Default: 0.25 */
  hairpinThreshold?: number
  /** Gaussian smoothing half-window. Default: 10 */
  smoothingWindow?: number
  /** Minimum arc length (m) before merging. Default: 8 */
  minSectorLength?: number
}

function distance(a: TrackPoint, b: TrackPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return Math.sqrt(dx * dx + dy * dy)
}

function computeCurvatures(points: TrackPoint[]): number[] {
  const n = points.length
  const curvatures = new Array<number>(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const bax = b.x - a.x,
      bay = b.y - a.y
    const cbx = c.x - b.x,
      cby = c.y - b.y
    const cross = bax * cby - bay * cbx
    const dab = Math.sqrt(bax * bax + bay * bay)
    const dbc = Math.sqrt(cbx * cbx + cby * cby)
    const dac = distance(a, c)
    const denom = dab * dbc * dac
    curvatures[i] = denom > 1e-9 ? (2 * Math.abs(cross)) / denom : 0
  }
  curvatures[0] = curvatures[1]
  curvatures[n - 1] = curvatures[n - 2]
  return curvatures
}

function gaussianSmooth(values: number[], halfWindow: number): number[] {
  const n = values.length
  const sigma = halfWindow / 2
  const kernel: number[] = []
  for (let i = -halfWindow; i <= halfWindow; i++) {
    kernel.push(Math.exp(-(i * i) / (2 * sigma * sigma)))
  }
  const kernelSum = kernel.reduce((a, b) => a + b, 0)
  const normKernel = kernel.map((k) => k / kernelSum)
  const smoothed = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) {
    let val = 0
    for (let j = -halfWindow; j <= halfWindow; j++) {
      const idx = Math.min(Math.max(i + j, 0), n - 1)
      val += values[idx] * normKernel[j + halfWindow]
    }
    smoothed[i] = val
  }
  return smoothed
}

function classify(k: number, straightThreshold: number, hairpinThreshold: number): SectorType {
  if (k >= hairpinThreshold) return 'hairpin'
  if (k >= straightThreshold) return 'corner'
  return 'straight'
}

function arcLength(points: TrackPoint[], from: number, to: number): number {
  let len = 0
  for (let i = from; i < to; i++) len += distance(points[i], points[i + 1])
  return len
}

export function detectSectors(track: TrackPoint[], options: DetectSectorsOptions = {}): Sector[] {
  const {
    straightThreshold = 0.05,
    hairpinThreshold = 0.25,
    smoothingWindow = 10,
    minSectorLength = 8,
  } = options

  if (track.length < 3) return []

  const raw = computeCurvatures(track)
  const smoothed = gaussianSmooth(raw, smoothingWindow)
  const types = smoothed.map((k) => classify(k, straightThreshold, hairpinThreshold))

  const rawSectors: Omit<Sector, 'id'>[] = []
  let start = 0
  for (let i = 1; i <= track.length; i++) {
    if (i === track.length || types[i] !== types[start]) {
      const end = i - 1
      const avg = smoothed.slice(start, end + 1).reduce((a, b) => a + b, 0) / (end - start + 1)
      rawSectors.push({ type: types[start], startIndex: start, endIndex: end, avgCurvature: avg })
      start = i
    }
  }

  let merged = true
  let sectors = rawSectors
  while (merged) {
    merged = false
    const next: Omit<Sector, 'id'>[] = []
    for (let i = 0; i < sectors.length; i++) {
      const s = sectors[i]
      const len = arcLength(track, s.startIndex, s.endIndex)
      if (len < minSectorLength && sectors.length > 1) {
        merged = true
        if (next.length > 0) {
          const prev = next[next.length - 1]
          prev.endIndex = s.endIndex
          const span = prev.endIndex - prev.startIndex + 1
          const avg =
            smoothed.slice(prev.startIndex, prev.endIndex + 1).reduce((a, b) => a + b, 0) / span
          prev.avgCurvature = avg
          prev.type = classify(avg, straightThreshold, hairpinThreshold)
        } else if (i + 1 < sectors.length) {
          const nxt = sectors[i + 1]
          nxt.startIndex = s.startIndex
          const span = nxt.endIndex - nxt.startIndex + 1
          const avg =
            smoothed.slice(nxt.startIndex, nxt.endIndex + 1).reduce((a, b) => a + b, 0) / span
          nxt.avgCurvature = avg
          nxt.type = classify(avg, straightThreshold, hairpinThreshold)
        }
      } else {
        next.push({ ...s })
      }
    }
    sectors = next
  }

  const stitched = sectors.map((s, i) => ({ ...s, id: i + 1 }))
  // Ensure no gaps between sectors
  stitched[0].startIndex = 0
  stitched[stitched.length - 1].endIndex = track.length - 1
  for (let i = 1; i < stitched.length; i++) {
    stitched[i].startIndex = stitched[i - 1].endIndex
  }
  return stitched
}
