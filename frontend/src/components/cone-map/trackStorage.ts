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
