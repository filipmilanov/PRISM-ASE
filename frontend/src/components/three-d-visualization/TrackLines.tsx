import { useMemo } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { enuPositionToThree } from './coords'
import { computeTrackBordersInThree, createClosedLoopPoints } from './trackBorders'
import type { Vec3 } from '../../zenoh/types'

interface TrackLinesProps {
  centerlinePoints: Vec3[]
  halfWidth: number
}

/**
 * Renders the track centerline (dark gray) and left/right borders (light gray,
 * almost white) offset by the track half-width.
 */
export function TrackLines({ centerlinePoints, halfWidth }: TrackLinesProps) {
  const { threeCL, leftBorder, rightBorder } = useMemo(() => {
    const pts = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    if (pts.length < 2 || halfWidth <= 0) {
      return { threeCL: pts, leftBorder: [] as THREE.Vector3[], rightBorder: [] as THREE.Vector3[] }
    }
    const { leftBorder, rightBorder } = computeTrackBordersInThree(pts, halfWidth)
    return { threeCL: pts, leftBorder, rightBorder }
  }, [centerlinePoints, halfWidth])

  if (threeCL.length < 2) return null

  return (
    <group>
      {/* Centerline */}
      <Line points={threeCL} color="#555555" lineWidth={2} />
      {/* Left border */}
      {leftBorder.length >= 2 && <Line points={leftBorder} color="#d0d0d0" lineWidth={1.5} />}
      {/* Right border */}
      {rightBorder.length >= 2 && <Line points={rightBorder} color="#d0d0d0" lineWidth={1.5} />}
    </group>
  )
}
