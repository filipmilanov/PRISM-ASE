import type { ConeColor, ConeData, TrackPoint } from './types'
import { CONE_COLOR_ORANGE_BIG } from './ConeModels'
import {
  GEOMETRY_ARC_LENGTH_EPSILON,
  GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ,
} from '../../constants'

const SOURCE_MODE_KEY = 'trackEditor.sourceMode'
const IMPORTED_DATA_KEY = 'trackEditor.importedData'
const DEFAULT_TRACK_NAME = 'prism-track'
// Arc-length compare epsilon.
const ARC_LENGTH_COMPARE_EPSILON = 1e-12

export type SourceMode = 'imported' | 'zenoh'

export type FsdsTrackMeta = {
  name: string
  startPosition: [number, number]
  startOrientation: number
}

export type FsdsTrackFile = {
  name: string
  x: number[]
  y: number[]
  color: number[]
  centerline: [number, number][]
  start_position: [number, number]
  start_orientation: number
  start_finish_line: [number, number][]
}

export type ImportedTrackData = {
  cones: ConeData[]
  track: TrackPoint[]
  meta?: FsdsTrackMeta
}

function parseTrackMeta(value: unknown): FsdsTrackMeta | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.name !== 'string') return undefined
  const start = record.startPosition
  if (!Array.isArray(start) || typeof start[0] !== 'number' || typeof start[1] !== 'number') {
    return undefined
  }
  if (typeof record.startOrientation !== 'number') return undefined
  return {
    name: record.name,
    startPosition: [start[0], start[1]],
    startOrientation: record.startOrientation,
  }
}

export function parseImportedCones(value: unknown): ConeData[] | null {
  if (!Array.isArray(value)) return null
  const cones: ConeData[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string') return null
    if (typeof record.x !== 'number' || typeof record.y !== 'number') return null
    if (typeof record.color !== 'number') return null
    if (typeof record.source !== 'string') return null
    cones.push({
      id: record.id,
      x: record.x,
      y: record.y,
      color: record.color as ConeColor,
      source: record.source,
    } as ConeData)
  }
  return cones
}

// FSDS → Prism cone color
function fsdsColorToConeColor(value: unknown): ConeColor {
  switch (value) {
    case 1:
      return 2
    case 2:
      return 1
    case 3:
      return 3
    default:
      return 0
  }
}

// Parse FSDS track file
export function parseFsdsTrackFile(
  value: unknown,
): { cones: ConeData[]; track: TrackPoint[]; meta: FsdsTrackMeta } | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const xs = record.x
  const ys = record.y
  const centerline = record.centerline
  if (!Array.isArray(xs) || !Array.isArray(ys) || !Array.isArray(centerline)) return null
  if (xs.length !== ys.length) return null

  const colors = Array.isArray(record.color) ? record.color : []
  const cones: ConeData[] = []
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i]
    const y = ys[i]
    if (typeof x !== 'number' || typeof y !== 'number') return null
    cones.push({
      id: `import:${i}`,
      x,
      y,
      color: fsdsColorToConeColor(colors[i]),
      source: 'manual',
    })
  }

  const startFinish = record.start_finish_line
  if (Array.isArray(startFinish)) {
    startFinish.forEach((point, i) => {
      if (Array.isArray(point) && typeof point[0] === 'number' && typeof point[1] === 'number') {
        cones.push({
          id: `import:sf:${i}`,
          x: point[0],
          y: point[1],
          color: CONE_COLOR_ORANGE_BIG,
          source: 'manual',
        })
      }
    })
  }

  const track: TrackPoint[] = []
  for (const point of centerline) {
    if (Array.isArray(point)) {
      if (typeof point[0] !== 'number' || typeof point[1] !== 'number') return null
      track.push({ x: point[0], y: point[1] })
    } else if (point && typeof point === 'object') {
      const p = point as Record<string, unknown>
      if (typeof p.x !== 'number' || typeof p.y !== 'number') return null
      track.push({ x: p.x, y: p.y })
    } else {
      return null
    }
  }
  if (track.length === 0) return null

  const name =
    typeof record.name === 'string' && record.name.length > 0 ? record.name : DEFAULT_TRACK_NAME
  const startRaw = record.start_position
  const startPosition: [number, number] =
    Array.isArray(startRaw) && typeof startRaw[0] === 'number' && typeof startRaw[1] === 'number'
      ? [startRaw[0], startRaw[1]]
      : [track[0].x, track[0].y]
  const startOrientation =
    typeof record.start_orientation === 'number'
      ? record.start_orientation
      : startOrientationFromTrack(track)

  return { cones, track, meta: { name, startPosition, startOrientation } }
}

function startOrientationFromTrack(track: TrackPoint[]): number {
  const first = track[0]
  const second = track[1]
  if (!first || !second) return 0
  return (Math.atan2(second.y - first.y, second.x - first.x) * 180) / Math.PI
}

// Prism → FSDS cone color
function coneColorToFsdsColor(color: ConeColor): number | null {
  switch (color) {
    case 2:
      return 1
    case 1:
      return 2
    case 3:
      return 3
    case 0:
      return 3
    default:
      return null
  }
}

// FS-Rules D 8.3: staging distance.
const START_POSE_OFFSET_M = 6.0

interface StartPose {
  position: [number, number]
  orientation: number
}

// Compute start pose from track metadata or big-orange cones.
function computeStartPose(
  meta: FsdsTrackMeta | null | undefined,
  track: TrackPoint[],
  startFinishCones: [number, number][],
): StartPose {
  // Use metadata directly.
  if (meta?.startPosition) {
    return {
      position: meta.startPosition,
      orientation: meta.startOrientation ?? startOrientationFromTrack(track),
    }
  }

  // Compute from big-orange cones.
  if (startFinishCones.length >= 2 && track.length >= 2) {
    // Big-orange midpoint.
    let midX = 0
    let midY = 0
    for (const [cx, cy] of startFinishCones) {
      midX += cx
      midY += cy
    }
    midX /= startFinishCones.length
    midY /= startFinishCones.length

    const n = track.length

    // Segment lengths.
    const segLen: number[] = []
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const dx = track[j].x - track[i].x
      const dy = track[j].y - track[i].y
      segLen.push(Math.sqrt(dx * dx + dy * dy))
    }

    // Cumulative arc lengths.
    const cumArc: number[] = [0]
    for (let i = 0; i < n; i++) {
      cumArc.push(cumArc[i] + segLen[i])
    }
    const totalLen = cumArc[n]
    if (totalLen < GEOMETRY_ARC_LENGTH_EPSILON) {
      return {
        position: [track[0].x, track[0].y],
        orientation: startOrientationFromTrack(track),
      }
    }

    // Project midpoint onto centerline.
    let projSeg = 0
    let projT = 0
    let projDist = Number.POSITIVE_INFINITY
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const ax = track[i].x
      const ay = track[i].y
      const abx = track[j].x - ax
      const aby = track[j].y - ay
      const abLenSq = abx * abx + aby * aby
      if (abLenSq < GEOMETRY_DEGENERATE_SEGMENT_EPSILON_SQ) continue
      const tRaw = ((midX - ax) * abx + (midY - ay) * aby) / abLenSq
      const t = Math.max(0, Math.min(1, tRaw))
      const cx = ax + t * abx
      const cy = ay + t * aby
      const d = (midX - cx) * (midX - cx) + (midY - cy) * (midY - cy)
      if (d < projDist) {
        projDist = d
        projSeg = i
        projT = t
      }
    }

    // Arc at projection.
    const lineArc = cumArc[projSeg] + projT * segLen[projSeg]

    // Walk back by staging offset.
    let stagingArc = (lineArc - START_POSE_OFFSET_M) % totalLen
    if (stagingArc < 0) stagingArc += totalLen

    // Segment containing staging arc.
    let stagingSeg = 0
    let stagingT = 0
    for (let i = 0; i < n; i++) {
      const segStart = cumArc[i]
      const segEnd = cumArc[i + 1]
      if (
        stagingArc >= segStart - ARC_LENGTH_COMPARE_EPSILON &&
        stagingArc <= segEnd + ARC_LENGTH_COMPARE_EPSILON
      ) {
        stagingSeg = i
        const d = segEnd - segStart
        stagingT = d > ARC_LENGTH_COMPARE_EPSILON ? (stagingArc - segStart) / d : 0
        break
      }
    }

    const s0 = track[stagingSeg]
    const s1 = track[(stagingSeg + 1) % n]
    const heading = (Math.atan2(s1.y - s0.y, s1.x - s0.x) * 180) / Math.PI

    return {
      position: [s0.x + stagingT * (s1.x - s0.x), s0.y + stagingT * (s1.y - s0.y)],
      orientation: heading,
    }
  }

  // Fallback: first point.
  return {
    position: track[0] ? [track[0].x, track[0].y] : [0, 0],
    orientation: startOrientationFromTrack(track),
  }
}

export function buildFsdsTrackFile(
  cones: ConeData[],
  track: TrackPoint[],
  meta?: FsdsTrackMeta | null,
): FsdsTrackFile {
  const x: number[] = []
  const y: number[] = []
  const color: number[] = []
  const startFinishLine: [number, number][] = []

  for (const cone of cones) {
    if (cone.color === CONE_COLOR_ORANGE_BIG) {
      startFinishLine.push([cone.x, cone.y])
      continue
    }
    const fsdsColor = coneColorToFsdsColor(cone.color)
    if (fsdsColor === null) continue
    x.push(cone.x)
    y.push(cone.y)
    color.push(fsdsColor)
  }

  const centerline: [number, number][] = track.map((point) => [point.x, point.y])
  if (centerline.length > 0) {
    const first = centerline[0]
    const last = centerline[centerline.length - 1]
    if (first[0] !== last[0] || first[1] !== last[1]) {
      centerline.push([first[0], first[1]])
    }
  }

  const startPose = computeStartPose(meta, track, startFinishLine)
  const startPosition = startPose.position
  const startOrientation = startPose.orientation

  return {
    name: meta?.name && meta.name.length > 0 ? meta.name : DEFAULT_TRACK_NAME,
    x,
    y,
    color,
    centerline,
    start_position: startPosition,
    start_orientation: startOrientation,
    start_finish_line: startFinishLine,
  }
}

export function parseImportedTrack(value: unknown): TrackPoint[] | null {
  if (!Array.isArray(value)) return null
  const points: TrackPoint[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const record = item as Record<string, unknown>
    if (typeof record.x !== 'number' || typeof record.y !== 'number') return null
    points.push({ x: record.x, y: record.y })
  }
  return points
}

export function loadSourceMode(): SourceMode {
  return sessionStorage.getItem(SOURCE_MODE_KEY) === 'imported' ? 'imported' : 'zenoh'
}

export function saveSourceMode(mode: SourceMode) {
  sessionStorage.setItem(SOURCE_MODE_KEY, mode)
}

export function loadImportedData(): ImportedTrackData | null {
  try {
    const raw = sessionStorage.getItem(IMPORTED_DATA_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { cones?: unknown; track?: unknown; meta?: unknown }
    const cones = parseImportedCones(parsed.cones ?? []) ?? []
    const track = parseImportedTrack(parsed.track)
    if (!track) return null
    return { cones, track, meta: parseTrackMeta(parsed.meta) }
  } catch (error) {
    console.error('Failed to load imported track data from storage', error)
    return null
  }
}

export function saveImportedData(data: ImportedTrackData) {
  try {
    sessionStorage.setItem(IMPORTED_DATA_KEY, JSON.stringify(data))
  } catch (error) {
    console.error('Failed to persist imported track data', error)
  }
}

export function clearImportedData() {
  sessionStorage.removeItem(IMPORTED_DATA_KEY)
}
