import { useMemo, memo } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { enuPositionToThree } from './coords'
import { computeTrackBordersInThree, createClosedLoopPoints } from './trackBorders'
import { extractOutlines, type ConeBoundaryModel } from './coneBorders'
import type { Vec3 } from '../../zenoh/types'
import {
  BORDER_COLOR,
  BORDER_LINE_WIDTH,
  RACELINE_COLOR,
  RACELINE_LINE_WIDTH,
} from '../../constants'

interface TrackLinesProps {
  centerlinePoints: Vec3[]
  racelinePoints: Vec3[]
  halfWidth: number
  showBorders?: boolean
  racelineLineWidth?: number
  coneBoundaries?: ConeBoundaryModel | null
  /** Suppress the raceline line. Borders remain visible. */
  hideRaceline?: boolean
}

/**
 * Renders raceline and left/right track borders offset by half-width.
 */
export const TrackLines = memo(function TrackLines({
  centerlinePoints,
  racelinePoints,
  halfWidth,
  showBorders = true,
  racelineLineWidth,
  coneBoundaries,
  hideRaceline = false,
}: TrackLinesProps) {
  const { threeRaceline, leftBorder, rightBorder } = useMemo(() => {
    const raceline = createClosedLoopPoints(racelinePoints.map((p) => enuPositionToThree(p)))
    if (!showBorders || centerlinePoints.length < 2 || halfWidth <= 0) {
      return {
        threeRaceline: raceline,
        leftBorder: [] as THREE.Vector3[],
        rightBorder: [] as THREE.Vector3[],
      }
    }
    // Use cone-derived outlines when available.
    if (coneBoundaries) {
      const { leftBorder, rightBorder } = extractOutlines(coneBoundaries)
      return { threeRaceline: raceline, leftBorder, rightBorder }
    }
    const centerline = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    const { leftBorder, rightBorder } = computeTrackBordersInThree(centerline, halfWidth)
    return { threeRaceline: raceline, leftBorder, rightBorder }
  }, [centerlinePoints, racelinePoints, halfWidth, showBorders, coneBoundaries])

  const hasBorders = showBorders && (leftBorder.length >= 2 || rightBorder.length >= 2)
  if (threeRaceline.length < 2 && !hasBorders) return null
  // No raceline and no borders: skip render.
  if (hideRaceline && !hasBorders) return null

  return (
    <group>
      {!hideRaceline && (
        <Line
          points={threeRaceline}
          color={RACELINE_COLOR}
          lineWidth={racelineLineWidth ?? RACELINE_LINE_WIDTH}
        />
      )}
      {/* Left border */}
      {showBorders && leftBorder.length >= 2 && (
        <Line points={leftBorder} color={BORDER_COLOR} lineWidth={BORDER_LINE_WIDTH} />
      )}
      {/* Right border */}
      {showBorders && rightBorder.length >= 2 && (
        <Line points={rightBorder} color={BORDER_COLOR} lineWidth={BORDER_LINE_WIDTH} />
      )}
    </group>
  )
})
