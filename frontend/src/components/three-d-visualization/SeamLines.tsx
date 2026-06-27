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
import { crossSectionAtS, type ConeBoundaryModel } from './coneBorders'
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
  /** Cone-derived boundary model (optional). When present, seam endpoints
   *  are interpolated from the real cone boundaries instead of the ±halfWidth
   *  centerline offset. */
  coneBoundaries?: ConeBoundaryModel | null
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
  coneBoundaries,
}: SeamLinesProps) {
  const lines = useMemo(() => {
    const pts = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    if (pts.length < 2 || halfWidth <= 0) return [] as [THREE.Vector3, THREE.Vector3][]

    const boundaries = getSeamBoundaries(splitBoundaries)

    // Use cone-derived cross-sections when the model is available.
    if (coneBoundaries) {
      const result: [THREE.Vector3, THREE.Vector3][] = []
      for (const s of boundaries) {
        if (s === hiddenBoundaryS) continue
        const { left, right } = crossSectionAtS(coneBoundaries, s)
        result.push([left, right])
      }
      return result
    }

    const cumulativeLengths = computeCumulativeLengths(pts)
    const totalLength = cumulativeLengths[cumulativeLengths.length - 1]

    const result: [THREE.Vector3, THREE.Vector3][] = []
    for (const s of boundaries) {
      if (s === hiddenBoundaryS) continue
      const pds = getPointAndDirectionAtS(pts, cumulativeLengths, totalLength, s)
      if (!pds) continue
      const { left, right } = computeCrossSectionEndpoints(pds.point, pds.direction, halfWidth)
      result.push([left, right])
    }
    return result
  }, [centerlinePoints, halfWidth, splitBoundaries, hiddenBoundaryS, coneBoundaries])

  if (lines.length === 0) return null

  return (
    <group>
      {lines.map((seg, i) => (
        <Line key={i} points={seg} color={color} lineWidth={SEAM_LINE_WIDTH} />
      ))}
    </group>
  )
})
