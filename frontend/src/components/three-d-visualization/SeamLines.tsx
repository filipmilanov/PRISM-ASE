import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { enuPositionToThree } from './coords'
import {
  computeCumulativeLengths,
  createClosedLoopPoints,
  getPointAndDirectionAtS,
  computeCrossSectionEndpoints,
} from './trackBorders'
import { getSeamBoundaries, type SplitBoundary } from './trackSegments'
import type { Vec3 } from '../../zenoh/types'
import { SEAM_LINE_WIDTH } from '../../constants'

interface SeamLinesProps {
  centerlinePoints: Vec3[]
  halfWidth: number
  splitBoundaries: SplitBoundary[]
  /** When non-null, the seam at this normalized position is hidden
   *  (the red merge line is snapped there instead). */
  hiddenBoundaryS?: number | null
  /** Line color. Default #ffffff. */
  color?: string
}

interface SeamData {
  s: number
  left: THREE.Vector3
  right: THREE.Vector3
}

/**
 * Renders white perpendicular lines at each segment boundary (the "seams"
 * between adjacent segments). Boundaries are explicit user-created cuts only.
 */
// memo: drei's <Line> re-links shader programs on reconcile. Per-frame
// re-renders (triggered by unrelated scene state) recompile shaders every
// frame, degrading frame rate. Props are referentially stable: memo skips.
export const SeamLines = memo(function SeamLines({
  centerlinePoints,
  halfWidth,
  splitBoundaries,
  hiddenBoundaryS,
  color = '#ffffff',
}: SeamLinesProps) {
  // All seam endpoints — does NOT depend on hiddenBoundaryS so mouse hover
  // never triggers a geometry rebuild. Each SeamData holds Vector3 refs
  // that remain stable across hover changes.
  const allSeams = useMemo((): SeamData[] => {
    const pts = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    if (pts.length < 2 || halfWidth <= 0) return []

    const cumulativeLengths = computeCumulativeLengths(pts)
    const totalLength = cumulativeLengths[cumulativeLengths.length - 1]
    const boundaries = getSeamBoundaries(splitBoundaries)

    const result: SeamData[] = []
    for (const s of boundaries) {
      const pds = getPointAndDirectionAtS(pts, cumulativeLengths, totalLength, s)
      if (!pds) continue
      const { left, right } = computeCrossSectionEndpoints(pds.point, pds.direction, halfWidth)
      result.push({ s, left, right })
    }
    return result
  }, [centerlinePoints, halfWidth, splitBoundaries])

  // Pack visible endpoints into a flat array for a single draw call.
  // drei's <Line segments> treats each consecutive pair as an independent segment.
  const points = useMemo((): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = []
    for (const { s, left, right } of allSeams) {
      if (s === hiddenBoundaryS) continue
      pts.push(left, right)
    }
    return pts
  }, [allSeams, hiddenBoundaryS])

  if (points.length < 2) return null

  return <Line points={points} segments color={color} lineWidth={SEAM_LINE_WIDTH} />
})
