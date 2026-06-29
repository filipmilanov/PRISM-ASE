import { describe, it, expect, beforeEach } from 'vitest'
import { nextSegmentName, resetSegmentCounter } from '@/components/telemetry-view/rerun/segmentNaming'

describe('telemetry-view: rerun segment naming', () => {
  beforeEach(() => resetSegmentCounter())

  it('produces zero-padded, monotonically increasing names', () => {
    expect(nextSegmentName()).toBe('segment_001')
    expect(nextSegmentName()).toBe('segment_002')
    expect(nextSegmentName()).toBe('segment_003')
  })

  it('restarts numbering after a reset (e.g. new recording)', () => {
    nextSegmentName()
    nextSegmentName()
    resetSegmentCounter()
    expect(nextSegmentName()).toBe('segment_001')
  })
})
