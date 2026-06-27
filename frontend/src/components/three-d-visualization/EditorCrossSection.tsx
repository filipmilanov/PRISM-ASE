import { useState, useMemo, useRef, memo } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { CROSS_SECTION_MERGE_COLOR, CROSS_SECTION_VALID_COLOR } from '../../constants'
import { enuPositionToThree } from './coords'
import {
  computeCumulativeLengths,
  createClosedLoopPoints,
  closestPointOnPolyline,
  getPointAndDirectionAtS,
  normalizeClosestResult,
} from './trackBorders'
import {
  canAddSplitBoundary,
  findClosestBoundary,
  findClosestBoundaryIndex,
  findSegmentContaining,
  type SplitBoundary,
  type TrackSegment,
} from './trackSegments'
import type { Vec3 } from '../../zenoh/types'
import {
  CROSS_SECTION_HOVER_ZONE_FACTOR,
  CROSS_SECTION_LINE_LIFT,
  CROSS_SECTION_LINE_WIDTH,
  CROSS_SECTION_MOVE_EPSILON_SQ,
  CROSS_SECTION_PROCESS_INTERVAL_MS,
  GEOMETRY_ARC_LENGTH_EPSILON,
  GEOMETRY_DIRECTION_EPSILON,
} from '../../constants'

interface EditorCrossSectionProps {
  centerlinePoints: Vec3[]
  halfWidth: number
  segments: TrackSegment[]
  splitBoundaries: SplitBoundary[]
  onHoveredSegment: (index: number | null) => void
  onSplitValidityChange: (isValid: boolean) => void
  /** Ref that this component writes the current normalized s into each frame. */
  currentSRef: React.MutableRefObject<number | null>
  /** Ref that this component writes the closest boundary index into each frame (or null). */
  closestBoundaryIndexRef: React.MutableRefObject<number | null>
  /** Called when the hidden seam (snapped-to boundary) changes. */
  onHiddenSeamChange: (boundaryS: number | null) => void
  /** When true, suppresses cross-section lines and split/merge refs (label-only mode). */
  readOnly?: boolean
}

/**
 * In editor mode: renders a cross-section line at the centerline point closest
 * to the mouse cursor. A split indicator means clicking creates a new boundary;
 * a merge indicator means clicking removes the closest seam, joining adjacent
 * segments. Reports the hovered segment index so the parent can shade it.
 */
export const EditorCrossSection = memo(function EditorCrossSection({
  centerlinePoints,
  halfWidth,
  segments,
  splitBoundaries,
  onHoveredSegment,
  onSplitValidityChange,
  currentSRef,
  closestBoundaryIndexRef,
  onHiddenSeamChange,
  readOnly = false,
}: EditorCrossSectionProps) {
  // Convert ENU→three, compute borders, and arc-length helpers.
  const { threeCL, cumulativeLengths, totalLength } = useMemo(() => {
    const pts = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    if (pts.length < 2 || halfWidth <= 0) {
      return {
        threeCL: pts,
        cumulativeLengths: [] as number[],
        totalLength: 0,
      }
    }
    const cumulativeLengths = computeCumulativeLengths(pts)
    const totalLength = cumulativeLengths[cumulativeLengths.length - 1]
    return { threeCL: pts, cumulativeLengths, totalLength }
  }, [centerlinePoints, halfWidth])

  type CrossSectionMode = 'valid' | 'merge' | 'none'
  const [crossPoints, setCrossPoints] = useState<THREE.Vector3[] | null>(null)
  const [crossSectionMode, setCrossSectionMode] = useState<CrossSectionMode>('none')

  // Refs for per-frame state and click handling.
  const raycasterRef = useRef(new THREE.Raycaster())
  const groundPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0))
  const worldPosRef = useRef(new THREE.Vector3())
  const segDirRef = useRef(new THREE.Vector3())
  const prevRef = useRef<{ left: THREE.Vector3; right: THREE.Vector3 } | null>(null)
  const prevSegmentIndexRef = useRef<number | null>(null)
  const prevHiddenSeamSRef = useRef<number | null>(null)
  // Caps hover recompute at ~30 Hz (see constant).
  const lastProcessRef = useRef(0)

  // Clear cross-section line and split/merge state, but keep segment hover.
  const clearCrossSection = () => {
    currentSRef.current = null
    closestBoundaryIndexRef.current = null
    prevRef.current = null
    onSplitValidityChange(false)
    if (crossPoints !== null) setCrossPoints(null)
    setCrossSectionMode('none')
    if (prevHiddenSeamSRef.current !== null) {
      prevHiddenSeamSRef.current = null
      onHiddenSeamChange(null)
    }
  }

  // Clear everything including segment hover.
  const clearHover = () => {
    clearCrossSection()
    if (prevSegmentIndexRef.current !== null) {
      prevSegmentIndexRef.current = null
      onHoveredSegment(null)
    }
  }

  useFrame(({ camera, pointer }) => {
    // Throttle to ~30 Hz. A cross-section cursor affordance doesn't need
    // 60 Hz updates; the hover affordance is perceptually identical at 30 Hz.
    const now = performance.now()
    if (now - lastProcessRef.current < CROSS_SECTION_PROCESS_INTERVAL_MS) return
    lastProcessRef.current = now

    if (threeCL.length < 2 || totalLength < GEOMETRY_ARC_LENGTH_EPSILON) {
      if (crossPoints !== null) setCrossPoints(null)
      clearHover()
      return
    }

    // Raycast from camera through pointer to the ground plane (world Y=0).
    const raycaster = raycasterRef.current
    raycaster.setFromCamera(pointer, camera)
    const worldPos = worldPosRef.current
    const hit = raycaster.ray.intersectPlane(groundPlaneRef.current, worldPos)
    if (!hit) {
      if (crossPoints !== null) setCrossPoints(null)
      clearHover()
      return
    }

    // Find the closest point on the centerline and its normalized s.
    const closest = closestPointOnPolyline(threeCL, worldPos)
    if (!closest) {
      if (crossPoints !== null) setCrossPoints(null)
      clearHover()
      return
    }

    const distToCenterline = worldPos.distanceTo(closest.point)

    // Three-zone cursor handling:
    //   Zone 1: ≤ halfWidth       → cross-section line + segment hover + split/merge
    //   Zone 2: near the track → segment hover only (no line, no split/merge)
    //   Zone 3: outside the hover zone → clear everything
    if (distToCenterline > halfWidth * CROSS_SECTION_HOVER_ZONE_FACTOR) {
      clearHover()
      return
    }

    const inSplitZone = distToCenterline <= halfWidth
    const s = normalizeClosestResult(cumulativeLengths, totalLength, closest)

    // Always determine which segment the cursor is in (for hover reporting).
    const found = findSegmentContaining(segments, s)
    const segIdx = found?.index ?? null

    if (segIdx !== prevSegmentIndexRef.current) {
      prevSegmentIndexRef.current = segIdx
      onHoveredSegment(segIdx)
    }

    // Outside the split zone: report hover but suppress split/merge visuals.
    if (!inSplitZone) {
      clearCrossSection()
      return
    }

    currentSRef.current = s

    // Which segment does s fall in, and what mode should the line display in?
    let mode: CrossSectionMode
    let hiddenSeamS: number | null = null
    if (readOnly) {
      // Label-only mode: still report hover but suppress all split/merge visuals.
      mode = 'none'
      closestBoundaryIndexRef.current = null
    } else if (found !== null) {
      if (canAddSplitBoundary(splitBoundaries, s, totalLength)) {
        mode = 'valid'
        closestBoundaryIndexRef.current = null
      } else {
        mode = 'merge'
        closestBoundaryIndexRef.current = findClosestBoundaryIndex(splitBoundaries, s)
        hiddenSeamS = findClosestBoundary(splitBoundaries, s)
      }
    } else {
      mode = 'none'
      closestBoundaryIndexRef.current = null
    }
    onSplitValidityChange(mode === 'valid')
    setCrossSectionMode(mode)

    // Report hidden seam changes (deduped).
    if (!readOnly && hiddenSeamS !== prevHiddenSeamSRef.current) {
      prevHiddenSeamSRef.current = hiddenSeamS
      onHiddenSeamChange(hiddenSeamS)
    } else if (readOnly && prevHiddenSeamSRef.current !== null) {
      prevHiddenSeamSRef.current = null
      onHiddenSeamChange(null)
    }

    // Compute cross-section endpoints.
    let centerPt: THREE.Vector3
    let dirX: number
    let dirZ: number

    if (mode === 'merge') {
      // Snap to the closest boundary position instead of following the cursor.
      if (hiddenSeamS === null) {
        if (crossPoints !== null) setCrossPoints(null)
        return
      }
      const snapped = getPointAndDirectionAtS(threeCL, cumulativeLengths, totalLength, hiddenSeamS)
      if (!snapped) {
        if (crossPoints !== null) setCrossPoints(null)
        return
      }
      centerPt = snapped.point
      dirX = -snapped.direction.z
      dirZ = snapped.direction.x
    } else if (mode === 'valid') {
      // Follow cursor: direction along the centerline segment (projected to XZ).
      const segDir = segDirRef.current.copy(threeCL[closest.index + 1]).sub(threeCL[closest.index])
      segDir.y = 0
      if (segDir.length() < GEOMETRY_DIRECTION_EPSILON) {
        if (crossPoints !== null) setCrossPoints(null)
        return
      }
      segDir.normalize()
      centerPt = closest.point
      dirX = -segDir.z
      dirZ = segDir.x
    } else {
      // mode === 'none': no line to draw.
      if (crossPoints !== null) setCrossPoints(null)
      return
    }

    // Left perpendicular in XZ: cross(Y-up, forward) = (-fwd.z, 0, fwd.x)
    const y = centerPt.y + CROSS_SECTION_LINE_LIFT

    const left = new THREE.Vector3(centerPt.x + dirX * halfWidth, y, centerPt.z + dirZ * halfWidth)
    const right = new THREE.Vector3(centerPt.x - dirX * halfWidth, y, centerPt.z - dirZ * halfWidth)

    // Skip update if endpoints haven't moved meaningfully.
    const prev = prevRef.current
    if (
      prev &&
      prev.left.distanceToSquared(left) < CROSS_SECTION_MOVE_EPSILON_SQ &&
      prev.right.distanceToSquared(right) < CROSS_SECTION_MOVE_EPSILON_SQ
    ) {
      return
    }
    prevRef.current = { left, right }
    setCrossPoints([left, right])
  })

  // Render

  return (
    <>
      {/* Cross-section line. */}
      {crossPoints && crossPoints.length >= 2 && crossSectionMode !== 'none' && (
        <Line
          points={crossPoints}
          color={
            crossSectionMode === 'valid' ? CROSS_SECTION_VALID_COLOR : CROSS_SECTION_MERGE_COLOR
          }
          lineWidth={CROSS_SECTION_LINE_WIDTH}
        />
      )}
    </>
  )
})
