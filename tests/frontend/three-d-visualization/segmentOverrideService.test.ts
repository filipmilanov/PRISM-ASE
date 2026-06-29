import { describe, it, expect } from 'vitest'
import {
  validateSegmentOverrideDocument,
  serializeSegmentOverrides,
  parseSegmentOverridesJson,
} from '@/lib/segmentOverrideService'
import type { TrackSegment } from '@/components/three-d-visualization/trackSegments'

// Frontend counterpart to the backend GoogleTest test_segment_overrides.cpp:
// the browser is the first validation gate for the segment_overrides_json
// parameter (FR-05), and the adapter re-validates against the same schema.

const validDoc = [
  { s0: 0.1, s1: 0.2, name: 'corner', parameters: { target_speed_mps: 2.5, max_brake: 0.8 } },
]

describe('segment overrides: schema validation', () => {
  it('accepts a well-formed document', () => {
    expect(() => validateSegmentOverrideDocument(validDoc)).not.toThrow()
  })

  it('rejects an unknown segment field (additionalProperties: false)', () => {
    const bad = [{ ...validDoc[0], color: 'red' }]
    expect(() => validateSegmentOverrideDocument(bad)).toThrow(/schema/i)
  })

  it('rejects a missing required field', () => {
    const bad = [{ s0: 0.1, s1: 0.2, name: 'corner' }]
    expect(() => validateSegmentOverrideDocument(bad)).toThrow(/schema/i)
  })

  it('rejects an unsafe / unlisted parameter name', () => {
    const bad = [{ ...validDoc[0], parameters: { control_rate_hz: 100 } }]
    expect(() => validateSegmentOverrideDocument(bad)).toThrow(/schema/i)
  })

  it('rejects an out-of-range value (max_throttle must be <= 1)', () => {
    const bad = [{ ...validDoc[0], parameters: { max_throttle: 1.2 } }]
    expect(() => validateSegmentOverrideDocument(bad)).toThrow(/schema/i)
  })

  it('rejects duplicate segment names', () => {
    const dup = [
      { s0: 0.1, s1: 0.2, name: 'corner', parameters: {} },
      { s0: 0.3, s1: 0.4, name: 'corner', parameters: {} },
    ]
    expect(() => validateSegmentOverrideDocument(dup)).toThrow(/duplicate segment name/i)
  })
})

describe('segment overrides: serialize', () => {
  const segments: TrackSegment[] = [
    { s0: 0, s1: 0.5 },
    { s0: 0.5, s1: 1 },
  ]
  const names = ['segment_001', 'segment_002']

  it('collapses to an empty array when a single-segment track has no enabled override', () => {
    const json = serializeSegmentOverrides([{ s0: 0, s1: 1 }], ['segment_001'], {
      segment_001: { target_speed_mps: { enabled: false, value: 2 } },
    })
    expect(json).toBe('[]')
  })

  it('still records segment boundaries on a multi-segment track even with no override', () => {
    const json = serializeSegmentOverrides(segments, names, {
      segment_001: { target_speed_mps: { enabled: false, value: 2 } },
    })
    const doc = JSON.parse(json)
    expect(doc).toHaveLength(2)
    expect(doc.every((s: { parameters: object }) => Object.keys(s.parameters).length === 0)).toBe(
      true,
    )
  })

  it('includes only enabled, finite overrides and drops disabled ones', () => {
    const json = serializeSegmentOverrides(segments, names, {
      segment_001: {
        target_speed_mps: { enabled: true, value: 3 },
        max_brake: { enabled: false, value: 0.9 },
      },
    })
    const doc = JSON.parse(json)
    expect(doc).toHaveLength(2)
    expect(doc[0].parameters).toEqual({ target_speed_mps: 3 })
    expect(doc[1].parameters).toEqual({})
  })
})

describe('segment overrides: round-trip (serialize -> parse)', () => {
  it('recovers the enabled overrides from serialized JSON', () => {
    const segments: TrackSegment[] = [
      { s0: 0, s1: 0.5 },
      { s0: 0.5, s1: 1 },
    ]
    const names = ['hairpin', 'straight']
    const json = serializeSegmentOverrides(segments, names, {
      hairpin: { target_speed_mps: { enabled: true, value: 2 }, max_brake: { enabled: true, value: 0.7 } },
    })

    const { segments: parsedSegments, overrides } = parseSegmentOverridesJson(json)
    expect(parsedSegments.map((s) => s.name)).toEqual(['hairpin', 'straight'])
    expect(overrides.hairpin.target_speed_mps).toEqual({ enabled: true, value: 2 })
    expect(overrides.hairpin.max_brake).toEqual({ enabled: true, value: 0.7 })
    expect(overrides.straight).toEqual({})
  })
})
