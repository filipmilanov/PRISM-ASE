// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  parseImportedCones,
  parseImportedTrack,
  parseFsdsTrackFile,
  buildFsdsTrackFile,
  loadSourceMode,
  saveSourceMode,
  loadImportedData,
  saveImportedData,
  clearImportedData,
} from '@/components/cone-map/trackStorage'
import type { ConeData } from '@/components/cone-map/types'

describe('trackStorage — parseImportedCones', () => {
  it('accepts a well-formed cone array', () => {
    const cones = parseImportedCones([{ id: 'c1', x: 1, y: 2, color: 2, source: 'manual' }])
    expect(cones).toEqual([{ id: 'c1', x: 1, y: 2, color: 2, source: 'manual' }])
  })

  it('rejects non-arrays and malformed entries', () => {
    expect(parseImportedCones(null)).toBeNull()
    expect(parseImportedCones('nope')).toBeNull()
    expect(parseImportedCones([{ id: 'c1', x: 'bad', y: 2, color: 2, source: 'manual' }])).toBeNull()
    expect(parseImportedCones([{ x: 1, y: 2, color: 2, source: 'manual' }])).toBeNull() // no id
  })
})

describe('trackStorage — parseImportedTrack', () => {
  it('accepts a numeric point array', () => {
    expect(parseImportedTrack([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ])
  })

  it('rejects non-arrays and points with missing coordinates', () => {
    expect(parseImportedTrack({})).toBeNull()
    expect(parseImportedTrack([{ x: 0 }])).toBeNull()
  })
})

describe('trackStorage — parseFsdsTrackFile', () => {
  it('maps FSDS cone colours and pulls in the start/finish line as big-orange cones', () => {
    const parsed = parseFsdsTrackFile({
      name: 'monza',
      x: [0, 1],
      y: [0, 1],
      color: [1, 2], // FSDS 1→blue(2), 2→yellow(1)
      centerline: [[0, 0], [1, 1]],
      start_finish_line: [[5, 5]],
    })
    expect(parsed).not.toBeNull()
    expect(parsed!.cones.map((c) => c.color)).toEqual([2, 1, 4])
    expect(parsed!.track).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }])
    expect(parsed!.meta.name).toBe('monza')
  })

  it('accepts centerline points given as {x,y} objects', () => {
    const parsed = parseFsdsTrackFile({
      x: [],
      y: [],
      centerline: [{ x: 2, y: 3 }],
    })
    expect(parsed!.track).toEqual([{ x: 2, y: 3 }])
  })

  it('derives a start orientation from the first centerline segment when absent', () => {
    const parsed = parseFsdsTrackFile({ x: [], y: [], centerline: [[0, 0], [1, 0]] })
    expect(parsed!.meta.startOrientation).toBeCloseTo(0) // heading due east → 0°
  })

  it('rejects structurally invalid files', () => {
    expect(parseFsdsTrackFile(null)).toBeNull()
    expect(parseFsdsTrackFile({ x: [0, 1], y: [0], centerline: [] })).toBeNull() // length mismatch
    expect(parseFsdsTrackFile({ x: [], y: [], centerline: [] })).toBeNull() // empty track
  })
})

describe('trackStorage — buildFsdsTrackFile', () => {
  it('round-trips colours and the start/finish line back to FSDS form', () => {
    const cones: ConeData[] = [
      { id: 'b', x: 0, y: 0, color: 2, source: 'manual' }, // blue → FSDS 1
      { id: 'y', x: 1, y: 1, color: 1, source: 'manual' }, // yellow → FSDS 2
      { id: 'sf', x: 5, y: 5, color: 4, source: 'manual' }, // big orange → start/finish line
    ]
    const file = buildFsdsTrackFile(cones, [{ x: 0, y: 0 }, { x: 1, y: 1 }])
    expect(file.color).toEqual([1, 2])
    expect(file.x).toEqual([0, 1])
    expect(file.start_finish_line).toEqual([[5, 5]])
  })

  it('closes the centerline loop when the last point differs from the first', () => {
    const file = buildFsdsTrackFile([], [{ x: 0, y: 0 }, { x: 1, y: 1 }])
    expect(file.centerline).toEqual([[0, 0], [1, 1], [0, 0]])
  })

  it('honours explicit meta over track-derived defaults', () => {
    const file = buildFsdsTrackFile([], [{ x: 0, y: 0 }], {
      name: 'custom',
      startPosition: [9, 9],
      startOrientation: 1.23,
    })
    expect(file.name).toBe('custom')
    expect(file.start_position).toEqual([9, 9])
    expect(file.start_orientation).toBe(1.23)
  })
})

describe('trackStorage — session persistence', () => {
  beforeEach(() => sessionStorage.clear())

  it('defaults the source mode to "zenoh" and round-trips an explicit mode', () => {
    expect(loadSourceMode()).toBe('zenoh')
    saveSourceMode('imported')
    expect(loadSourceMode()).toBe('imported')
  })

  it('persists and restores imported track data', () => {
    const data = {
      cones: [{ id: 'c1', x: 1, y: 2, color: 2 as const, source: 'manual' as const }],
      track: [{ x: 0, y: 0 }],
      meta: { name: 't', startPosition: [0, 0] as [number, number], startOrientation: 0 },
    }
    saveImportedData(data)
    expect(loadImportedData()).toEqual(data)
  })

  it('returns null after the imported data is cleared', () => {
    saveImportedData({ cones: [], track: [{ x: 0, y: 0 }] })
    clearImportedData()
    expect(loadImportedData()).toBeNull()
  })

  it('returns null when stored data is corrupt', () => {
    sessionStorage.setItem('trackEditor.importedData', '{not json')
    expect(loadImportedData()).toBeNull()
  })
})
