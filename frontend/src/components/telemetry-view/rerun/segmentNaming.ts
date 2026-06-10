// Segment naming convention: segment_001, segment_002, ...
import { SEGMENT_NAME_ZERO_PAD_WIDTH } from '../../../constants'

const SEGMENT_PREFIX = 'segment'

let segmentCounter = 0

export function nextSegmentName(): string {
  segmentCounter += 1
  return `${SEGMENT_PREFIX}_${String(segmentCounter).padStart(SEGMENT_NAME_ZERO_PAD_WIDTH, '0')}`
}

export function resetSegmentCounter(): void {
  segmentCounter = 0
}
