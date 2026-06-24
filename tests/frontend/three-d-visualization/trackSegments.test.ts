import { describe, it, expect } from 'vitest'
import {
  formatSegmentName,
  displaySegmentName,
  deriveSegments,
  findSegmentContaining,
} from '@/components/three-d-visualization/trackSegments'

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
