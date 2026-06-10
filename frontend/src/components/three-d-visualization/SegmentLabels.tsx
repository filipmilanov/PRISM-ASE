import { useMemo, memo } from 'react'
import * as THREE from 'three'
import { Html } from '@react-three/drei'
import {
  GEOMETRY_ARC_LENGTH_EPSILON,
  SEGMENT_LABEL_LIFT,
  SEGMENT_LABEL_OFFSET_FACTOR,
} from '../../constants'
import { enuPositionToThree } from './coords'
import {
  computeCumulativeLengths,
  createClosedLoopPoints,
  getPointAndDirectionAtS,
} from './trackBorders'
import { type TrackSegment, MAX_SEGMENT_LABEL_DISPLAY_LENGTH } from './trackSegments'
import type { Vec3 } from '../../zenoh/types'
import './styles.css'

interface SegmentLabelsProps {
  centerlinePoints: Vec3[]
  halfWidth: number
  segments: TrackSegment[]
  segmentNames: string[]
}

interface LabelData {
  position: THREE.Vector3
  text: string
}

/**
 * Renders segment name labels as billboard-style 2D text (always facing camera)
 * positioned at each segment's midpoint. Labels are pointer-transparent so they
 * never block segment hover detection or click handling in the underlying canvas.
 */
export const SegmentLabels = memo(function SegmentLabels({
  centerlinePoints,
  halfWidth,
  segments,
  segmentNames,
}: SegmentLabelsProps) {
  const labels = useMemo(() => {
    if (centerlinePoints.length < 2 || halfWidth <= 0) return []

    const threeCL = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    const cumulativeLengths = computeCumulativeLengths(threeCL)
    const totalLength = cumulativeLengths[cumulativeLengths.length - 1]
    if (totalLength < GEOMETRY_ARC_LENGTH_EPSILON) return []

    const result: LabelData[] = []
    for (let i = 0; i < segments.length && i < segmentNames.length; i++) {
      const seg = segments[i]
      // Midpoint along the track (handles wrap-around where s0 > s1).
      const midS = seg.s0 <= seg.s1 ? (seg.s0 + seg.s1) / 2 : ((seg.s0 + seg.s1 + 1) / 2) % 1

      const pds = getPointAndDirectionAtS(threeCL, cumulativeLengths, totalLength, midS)
      if (!pds) continue

      // Offset slightly toward the inside of the track.
      const halfOffset = halfWidth * SEGMENT_LABEL_OFFSET_FACTOR
      const perpX = -pds.direction.z
      const perpZ = pds.direction.x
      const pos = new THREE.Vector3(
        pds.point.x + perpX * halfOffset,
        pds.point.y + SEGMENT_LABEL_LIFT,
        pds.point.z + perpZ * halfOffset,
      )

      const name = segmentNames[i]
      result.push({
        position: pos,
        text:
          name.length > MAX_SEGMENT_LABEL_DISPLAY_LENGTH
            ? name.slice(0, MAX_SEGMENT_LABEL_DISPLAY_LENGTH) + '…'
            : name,
      })
    }
    return result
  }, [centerlinePoints, halfWidth, segments, segmentNames])

  if (labels.length === 0) return null

  return (
    <group>
      {labels.map((label, i) => (
        <Html
          key={i}
          position={label.position}
          center
          zIndexRange={[0, 0]}
          className="segment-label-html"
        >
          <span className="segment-label">{label.text}</span>
        </Html>
      ))}
    </group>
  )
})
