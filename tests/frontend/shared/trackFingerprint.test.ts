import { describe, it, expect } from 'vitest'
import { createTrackFingerprint, type TrackFingerprintCone } from '@/lib/trackFingerprint'
import type { Vec3 } from '@/zenoh/types'

const centerline: Vec3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 1, y: 0, z: 0 },
  { x: 2, y: 1, z: 0 },
]
const cones: TrackFingerprintCone[] = [
  { x: 0.5, y: 1, color: 1 },
  { x: 0.5, y: -1, color: 2 },
]

describe('shared: createTrackFingerprint', () => {
  it('is deterministic for identical input', () => {
    expect(createTrackFingerprint(centerline, cones)).toBe(createTrackFingerprint(centerline, cones))
  })

  it('carries the algorithm version as a prefix', () => {
    expect(createTrackFingerprint(centerline, cones)).toMatch(/^track-v2-murmur2:/)
  })

  it('changes when a cone moves beyond the quantization precision (1 mm)', () => {
    const moved = [{ ...cones[0], x: cones[0].x + 0.01 }, cones[1]]
    expect(createTrackFingerprint(centerline, moved)).not.toBe(
      createTrackFingerprint(centerline, cones),
    )
  })

  it('is stable for sub-millimetre jitter below the quantization step', () => {
    const jittered = [{ ...cones[0], x: cones[0].x + 0.0001 }, cones[1]]
    expect(createTrackFingerprint(centerline, jittered)).toBe(
      createTrackFingerprint(centerline, cones),
    )
  })

  it('changes when a cone colour changes', () => {
    const recoloured = [{ ...cones[0], color: 4 }, cones[1]]
    expect(createTrackFingerprint(centerline, recoloured)).not.toBe(
      createTrackFingerprint(centerline, cones),
    )
  })

  it('is order-sensitive (a reordered centerline is a different track)', () => {
    const reversed = [...centerline].reverse()
    expect(createTrackFingerprint(reversed, cones)).not.toBe(
      createTrackFingerprint(centerline, cones),
    )
  })
})
