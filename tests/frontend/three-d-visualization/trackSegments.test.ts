import { describe, it, expect } from 'vitest'
import {
  formatSegmentName,
  displaySegmentName,
  deriveSegments,
  findSegmentContaining,
  canAddSplitBoundary,
  addSplitBoundary,
  findClosestBoundary,
  findClosestBoundaryIndex,
  removeSingleBoundary,
  getSeamBoundaries,
} from '@/components/three-d-visualization/trackSegments'

// MIN_SEGMENT_LENGTH_M is 6.0; a 100 m loop makes the minimum normalised gap 0.06,
// which keeps the arithmetic in these cases easy to reason about.
const LOOP = 100

describe('three-d trackSegments: naming', () => {
  it('zero-pads the backend segment key', () => {
    expect(formatSegmentName(1)).toBe('segment_001')
    expect(formatSegmentName(42)).toBe('segment_042')
  })

  it('renders a human-readable display label', () => {
    expect(displaySegmentName('segment_001')).toBe('Segment 1')
    expect(displaySegmentName('segment_042')).toBe('Segment 42')
  })
})

describe('three-d trackSegments: deriveSegments', () => {
  it('returns the whole loop when there are fewer than two boundaries', () => {
    expect(deriveSegments([])).toEqual([{ s0: 0, s1: 1 }])
    expect(deriveSegments([0.5])).toEqual([{ s0: 0, s1: 1 }])
  })

  it('divides the closed loop at the (sorted) boundaries, including the wrap segment', () => {
    const segments = deriveSegments([0.25, 0.75])
    expect(segments).toEqual([
      { s0: 0.25, s1: 0.75 },
      { s0: 0.75, s1: 0.25 }, // wraps across the start/finish line
    ])
  })
})

describe('three-d trackSegments: findSegmentContaining', () => {
  const segments = deriveSegments([0.25, 0.75])

  it('finds a normal (non-wrapping) segment', () => {
    expect(findSegmentContaining(segments, 0.5)?.index).toBe(0)
  })

  it('finds the wrap-around segment on both sides of the seam', () => {
    expect(findSegmentContaining(segments, 0.9)?.index).toBe(1)
    expect(findSegmentContaining(segments, 0.1)?.index).toBe(1)
  })

  it('returns null for an out-of-range position', () => {
    expect(findSegmentContaining(segments, -0.1)).toBeNull()
    expect(findSegmentContaining(segments, 1.5)).toBeNull()
  })
})

describe('three-d trackSegments: canAddSplitBoundary', () => {
  it('refuses any split when the loop is too short for two minimum segments', () => {
    expect(canAddSplitBoundary([], 0.5, 10)).toBe(false) // 10 m < 2 × 6 m
  })

  it('allows the very first boundary on a long-enough loop', () => {
    expect(canAddSplitBoundary([], 0.5, LOOP)).toBe(true)
  })

  it('rejects a boundary that crowds an existing one below the minimum gap', () => {
    // 0.52 is only 2 m from the boundary at 0.5 — under the 6 m minimum.
    expect(canAddSplitBoundary([0.5], 0.52, LOOP)).toBe(false)
  })

  it('accepts a boundary that leaves both new arcs above the minimum length', () => {
    expect(canAddSplitBoundary([0.5], 0.7, LOOP)).toBe(true)
  })

  it('checks the gap to both neighbours when inserting between two boundaries', () => {
    expect(canAddSplitBoundary([0.3, 0.6], 0.45, LOOP)).toBe(true)
    expect(canAddSplitBoundary([0.3, 0.6], 0.61, LOOP)).toBe(false) // 1 m from 0.6
  })

  it('measures neighbours across the start/finish seam for a wrap insertion', () => {
    // Inserting at 0.9 sits between 0.6 and (wrapping) 0.3 — both arcs are long.
    expect(canAddSplitBoundary([0.3, 0.6], 0.9, LOOP)).toBe(true)
  })
})

describe('three-d trackSegments: addSplitBoundary', () => {
  it('inserts a valid boundary and keeps the list sorted', () => {
    expect(addSplitBoundary([0.5], 0.2, LOOP)).toEqual([0.2, 0.5])
  })

  it('returns the original list unchanged when the boundary is invalid', () => {
    const boundaries = [0.5]
    expect(addSplitBoundary(boundaries, 0.52, LOOP)).toBe(boundaries)
  })
})

describe('three-d trackSegments: closest-boundary lookup', () => {
  it('returns null when there are no boundaries', () => {
    expect(findClosestBoundary([], 0.5)).toBeNull()
    expect(findClosestBoundaryIndex([], 0.5)).toBeNull()
  })

  it('finds the nearest boundary and its index in the sorted list', () => {
    expect(findClosestBoundary([0.2, 0.5, 0.8], 0.55)).toBe(0.5)
    expect(findClosestBoundaryIndex([0.2, 0.5, 0.8], 0.55)).toBe(1)
  })

  it('measures distance across the seam (0.95 is closest to 0.05)', () => {
    expect(findClosestBoundary([0.05, 0.5], 0.95)).toBe(0.05)
  })
})

describe('three-d trackSegments: removeSingleBoundary / getSeamBoundaries', () => {
  it('removes the boundary at the given sorted index', () => {
    expect(removeSingleBoundary([0.2, 0.5, 0.8], 1)).toEqual([0.2, 0.8])
  })

  it('wraps out-of-range indices into the array', () => {
    expect(removeSingleBoundary([0.2, 0.5, 0.8], 3)).toEqual([0.5, 0.8]) // 3 % 3 = 0
    expect(removeSingleBoundary([0.2, 0.5, 0.8], -1)).toEqual([0.2, 0.5]) // last element
  })

  it('is a no-op on an empty list', () => {
    expect(removeSingleBoundary([], 0)).toEqual([])
  })

  it('returns seam boundaries sorted, collapsing out-of-range values to 0', () => {
    expect(getSeamBoundaries([0.8, 0.2, 0.5])).toEqual([0.2, 0.5, 0.8])
    expect(getSeamBoundaries([0.5, 1.5])).toEqual([0, 0.5])
  })
})
