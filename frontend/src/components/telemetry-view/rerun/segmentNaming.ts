// Segment naming convention: segment_001, segment_002, ...
const SEGMENT_PREFIX = 'segment'

let segmentCounter = 0

export function nextSegmentName(): string {
  segmentCounter += 1
  return `${SEGMENT_PREFIX}_${String(segmentCounter).padStart(3, '0')}`
}

export function resetSegmentCounter(): void {
  segmentCounter = 0
}
