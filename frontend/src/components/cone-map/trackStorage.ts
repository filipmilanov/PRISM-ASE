import type { ConeColor, ConeData, TrackPoint } from './types'

const SOURCE_MODE_KEY = 'trackEditor.sourceMode'
const IMPORTED_DATA_KEY = 'trackEditor.importedData'

export type SourceMode = 'imported' | 'zenoh'

export type ImportedTrackData = {
  cones: ConeData[]
  track: TrackPoint[]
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

function fsdsColorToConeColor(value: unknown): ConeColor {
  switch (value) {
    case 1:
      return 2 // FSDS left (blue) -> Prism blue
    case 2:
      return 1 // FSDS right (yellow) -> Prism yellow
    case 3:
      return 3 // FSDS mini orange -> Prism orange (small)
    default:
      return 0
  }
}

// FSDS simulator track files rendering
export function parseFsdsTrackFile(
  value: unknown,
): { cones: ConeData[]; track: TrackPoint[] } | null {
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
          color: 4, // orange (big)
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

  return { cones, track }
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
  return localStorage.getItem(SOURCE_MODE_KEY) === 'imported' ? 'imported' : 'zenoh'
}

export function saveSourceMode(mode: SourceMode) {
  localStorage.setItem(SOURCE_MODE_KEY, mode)
}

export function loadImportedData(): ImportedTrackData | null {
  try {
    const raw = localStorage.getItem(IMPORTED_DATA_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { cones?: unknown; track?: unknown }
    const cones = parseImportedCones(parsed.cones ?? []) ?? []
    const track = parseImportedTrack(parsed.track)
    if (!track) return null
    return { cones, track }
  } catch (error) {
    console.error('Failed to load imported track data from storage', error)
    return null
  }
}

export function saveImportedData(data: ImportedTrackData) {
  try {
    localStorage.setItem(IMPORTED_DATA_KEY, JSON.stringify(data))
  } catch (error) {
    console.error('Failed to persist imported track data', error)
  }
}

export function clearImportedData() {
  localStorage.removeItem(IMPORTED_DATA_KEY)
}
