import { describe, it, expect } from 'vitest'
import {
  wouldOverlapCone,
  trackSelfIntersects,
  trackCrossesConeBoundary,
  findConeColorViolation,
  getOrangeConesDistanceViolation,
} from '@/components/cone-map/trackValidation'
import type { ConeData, ConeColor, TrackPoint } from '@/components/cone-map/types'

// Cone-colour ids (see ConeModels): 0 orange-mini, 1 yellow, 2 blue, 3 orange-small, 4 orange-big.
const YELLOW: ConeColor = 1
const BLUE: ConeColor = 2
const ORANGE_BIG: ConeColor = 4

function cone(id: string, x: number, y: number, color: ConeColor = YELLOW): ConeData {
  return { id, x, y, color, source: 'manual' }
}

function pts(...xy: [number, number][]): TrackPoint[] {
  return xy.map(([x, y]) => ({ x, y }))
}

// A straight centerline running east makes the "side" of a cone unambiguous:
// +y is left of travel, -y is right of travel.
const straightTrack = pts([0, 0], [10, 0])

describe('trackValidation — wouldOverlapCone', () => {
  it('flags a move that lands within the combined footprint of two cones', () => {
    const cones = [cone('a', 0, 0), cone('b', 1, 0)]
    // Two yellow cones have radius ~0.171 each → overlap below ~0.34 apart.
    expect(wouldOverlapCone(cones, 'a', 0.95, 0)).toBe(true)
  })

  it('allows a move that keeps clear of every other cone', () => {
    const cones = [cone('a', 0, 0), cone('b', 1, 0)]
    expect(wouldOverlapCone(cones, 'a', 0, 0)).toBe(false)
  })

  it('never overlaps with itself', () => {
    const cones = [cone('a', 0, 0)]
    expect(wouldOverlapCone(cones, 'a', 0, 0)).toBe(false)
  })

  it('returns false when the moving id is unknown', () => {
    expect(wouldOverlapCone([cone('a', 0, 0)], 'ghost', 0, 0)).toBe(false)
  })
})

describe('trackValidation — trackSelfIntersects', () => {
  it('is false for a track too short to cross itself', () => {
    expect(trackSelfIntersects(pts([0, 0], [1, 1], [2, 2]))).toBe(false)
  })

  it('is false for a simple non-crossing path', () => {
    expect(trackSelfIntersects(pts([0, 0], [2, 0], [2, 2], [0, 2]))).toBe(false)
  })

  it('detects a bow-tie crossing between non-adjacent segments', () => {
    expect(trackSelfIntersects(pts([0, 0], [2, 2], [2, 0], [0, 2]))).toBe(true)
  })

  it('treats collinear (touching but not crossing) segments as non-intersecting', () => {
    expect(trackSelfIntersects(pts([0, 0], [1, 0], [2, 0], [3, 0]))).toBe(false)
  })
})

describe('trackValidation — trackCrossesConeBoundary', () => {
  // Left wall at y=+1, right wall at y=-1, both spanning the straight track.
  const cones = [
    cone('l0', 0, 1, BLUE),
    cone('l1', 5, 1, BLUE),
    cone('r0', 0, -1, YELLOW),
    cone('r1', 5, -1, YELLOW),
  ]

  it('is false when the track stays inside the cone corridor', () => {
    expect(trackCrossesConeBoundary(pts([1, 0], [4, 0]), cones)).toBe(false)
  })

  it('is true when the track bulges out across a boundary wall', () => {
    // A detour spiking up to y=5 must pierce the left wall (y=1) twice.
    expect(trackCrossesConeBoundary(pts([1, 0], [2.5, 5], [4, 0]), cones)).toBe(true)
  })

  it('is false when there are no cones to form a boundary', () => {
    expect(trackCrossesConeBoundary(straightTrack, [])).toBe(false)
  })
})

describe('trackValidation — findConeColorViolation', () => {
  // Blue belongs on the left (+y), yellow on the right (-y) of travel.
  it('returns null when colours sit on their correct sides and orange is near start', () => {
    const cones = [
      cone('b', 5, 2, BLUE),
      cone('y', 5, -2, YELLOW),
      cone('o', 1, 0, ORANGE_BIG),
    ]
    expect(findConeColorViolation(straightTrack, cones)).toBeNull()
  })

  it('flags a blue cone placed on the right', () => {
    const cones = [cone('b', 5, -2, BLUE), cone('y', 5, -3, YELLOW)]
    expect(findConeColorViolation(straightTrack, cones)).toBe('blueNotLeft')
  })

  it('flags a yellow cone placed on the left', () => {
    const cones = [cone('b', 5, 3, BLUE), cone('y', 5, 2, YELLOW)]
    expect(findConeColorViolation(straightTrack, cones)).toBe('yellowNotRight')
  })

  it('returns null for an empty cone set or a degenerate track', () => {
    expect(findConeColorViolation(straightTrack, [])).toBeNull()
    expect(findConeColorViolation(pts([0, 0]), [cone('b', 1, 1, BLUE)])).toBeNull()
  })
})

describe('trackValidation — getOrangeConesDistanceViolation', () => {
  // The big-orange pair marks the start/finish gate. The rule measures each big
  // orange against the segment spanned by the first and last big orange, and
  // flags any that strays > 3 m off that line (a cone left behind elsewhere).

  it('returns null with fewer than two big orange cones (nothing to span)', () => {
    expect(getOrangeConesDistanceViolation([])).toBeNull()
    expect(getOrangeConesDistanceViolation([cone('o', 30, 0, ORANGE_BIG)])).toBeNull()
  })

  it('passes a tidy start/finish gate (all big oranges on the spanning line)', () => {
    const cones = [
      cone('o1', 0, 0, ORANGE_BIG),
      cone('o2', 5, 0, ORANGE_BIG), // on the segment o1→o3
      cone('o3', 10, 0, ORANGE_BIG),
    ]
    expect(getOrangeConesDistanceViolation(cones)).toBeNull()
  })

  it('flags a big orange stranded off the start/finish line', () => {
    const cones = [
      cone('o1', 0, 0, ORANGE_BIG), // segment endpoint a
      cone('o2', 0, 5, ORANGE_BIG), // 5 m off the x-axis segment ≫ 3 m
      cone('o3', 10, 0, ORANGE_BIG), // segment endpoint b
    ]
    expect(getOrangeConesDistanceViolation(cones)).toBe('orangeNotOnStart')
  })
})
