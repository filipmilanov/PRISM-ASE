import { useState, useMemo, useRef, memo } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import {
  CROSS_SECTION_MERGE_COLOR,
  CROSS_SECTION_MOVE_COLOR,
  CROSS_SECTION_VALID_COLOR,
} from '../../constants'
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
import type { MutableRefObject } from 'react'
import {
  CROSS_SECTION_HOVER_ZONE_FACTOR,
  CROSS_SECTION_LINE_LIFT,
  CROSS_SECTION_LINE_WIDTH,
  CROSS_SECTION_MOVE_EPSILON_SQ,
  CROSS_SECTION_PROCESS_INTERVAL_MS,
  GEOMETRY_ARC_LENGTH_EPSILON,
  GEOMETRY_DIRECTION_EPSILON,
  MIN_SEGMENT_LENGTH_M,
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
  /** True: hovering a seam shows the red delete indicator.
   *  False: hovering shows a white move indicator for dragging. */
  deleteMode?: boolean
  /** Called each frame during a boundary drag: (sorted boundary index, new s). */
  onMoveBoundary?: (boundaryIndex: number, newS: number) => void
  /** Boundary s when dragging, null when idle. Read each frame by useFrame. */
  dragRef: MutableRefObject<number | null>
}

/**
 * Cross-section line at the closest centerline point to the cursor.
 * Three rendering modes:
 *  - valid (green): new split boundary
 *  - move  (white): draggable boundary seam
 *  - merge (red):   deletable boundary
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
  deleteMode = false,
  onMoveBoundary,
  dragRef,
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

  type CrossSectionMode = 'valid' | 'merge' | 'move' | 'none'
  const [crossPoints, setCrossPoints] = useState<THREE.Vector3[] | null>(null)
  const [crossSectionMode, setCrossSectionMode] = useState<CrossSectionMode>('none')

  // Split icon position near the green preview line.
  const [splitIconPos, setSplitIconPos] = useState<THREE.Vector3 | null>(null)
  // Delete icon position near the red merge line.
  const [deleteIconPos, setDeleteIconPos] = useState<THREE.Vector3 | null>(null)

  // Arrow indicators for draggable boundaries. Flat triangles centered
  // on the boundary, offset along the centerline tangent.
  const [arrowState, setArrowState] = useState<{
    position: THREE.Vector3
    tanX: number
    tanZ: number
    showLeft: boolean
    showRight: boolean
    dragging: boolean
  } | null>(null)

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

  // Drag state: the sorted index of the boundary being dragged, or null.
  const dragBoundaryIndexRef = useRef<number | null>(null)

  const { size } = useThree()

  const updateArrows = (
    pos: THREE.Vector3,
    tanX: number,
    tanZ: number,
    canLeft: boolean,
    canRight: boolean,
    dragging: boolean,
  ) => {
    setArrowState({
      position: pos.clone(),
      tanX,
      tanZ,
      showLeft: canLeft,
      showRight: canRight,
      dragging,
    })
  }

  const clearArrows = () => {
    if (arrowState !== null) setArrowState(null)
  }

  // Clear cross-section line and split/merge state, but keep segment hover.
  const clearCrossSection = () => {
    currentSRef.current = null
    closestBoundaryIndexRef.current = null
    prevRef.current = null
    onSplitValidityChange(false)
    if (crossPoints !== null) setCrossPoints(null)
    setCrossSectionMode('none')
    if (splitIconPos !== null) setSplitIconPos(null)
    if (deleteIconPos !== null) setDeleteIconPos(null)
    clearArrows()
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
    // Throttled to ~30 Hz.
    const now = performance.now()
    if (now - lastProcessRef.current < CROSS_SECTION_PROCESS_INTERVAL_MS) return
    lastProcessRef.current = now

    // Drag: boundary follows cursor each frame.
    if (dragRef.current !== null) {
      if (threeCL.length < 2 || totalLength < GEOMETRY_ARC_LENGTH_EPSILON) return

      const raycaster = raycasterRef.current
      raycaster.setFromCamera(pointer, camera)
      const worldPos = worldPosRef.current
      const hit = raycaster.ray.intersectPlane(groundPlaneRef.current, worldPos)
      if (!hit) return

      const closest = closestPointOnPolyline(threeCL, worldPos)
      if (!closest) return

      const cursorS = normalizeClosestResult(cumulativeLengths, totalLength, closest)

      // First frame: record the boundary index.
      if (dragBoundaryIndexRef.current === null) {
        const sorted = [...splitBoundaries].sort((a, b) => a - b)
        dragBoundaryIndexRef.current = sorted.indexOf(dragRef.current)
      }

      const boundaryIdx = dragBoundaryIndexRef.current
      if (boundaryIdx === -1) return

      // Allowed range from the cyclic neighbors.
      const sorted = [...splitBoundaries].sort((a, b) => a - b)
      const n = sorted.length
      const cur = sorted[boundaryIdx]
      const leftVal = sorted[(boundaryIdx - 1 + n) % n]
      const rightVal = sorted[(boundaryIdx + 1) % n]

      // Expand bounds for cyclic wrap.
      let lo = leftVal
      if (leftVal > cur) lo = leftVal - 1
      let hi = rightVal
      if (rightVal < cur) hi = rightVal + 1

      // Clamp boundary to [lo+gap, hi-gap]. Snap to the cyclically nearer bound when outside.
      const minGap = totalLength > 0 ? MIN_SEGMENT_LENGTH_M / totalLength : 0.001
      const loBound = lo + minGap
      const hiBound = hi - minGap

      // Shift cursorS into the [loBound, hiBound] revolution.
      const mid = (loBound + hiBound) / 2
      let shifted = cursorS
      if (shifted < mid - 0.5) shifted += 1
      else if (shifted > mid + 0.5) shifted -= 1

      let newS: number
      if (shifted >= loBound && shifted <= hiBound) {
        newS = shifted // inside valid range
      } else {
        // Outside: pick the nearer bound by cyclic distance.
        const norm = (v: number) => ((v % 1) + 1) % 1
        const nLo = norm(loBound)
        const nHi = norm(hiBound)
        const dLo = Math.abs(cursorS - nLo)
        const dHi = Math.abs(cursorS - nHi)
        const cLo = Math.min(dLo, 1 - dLo)
        const cHi = Math.min(dHi, 1 - dHi)
        newS = cLo <= cHi ? loBound : hiBound
      }

      // Wrap back into [0, 1).
      if (newS < 0) newS += 1
      if (newS >= 1) newS -= 1

      onMoveBoundary?.(boundaryIdx, newS)

      const snapped = getPointAndDirectionAtS(threeCL, cumulativeLengths, totalLength, newS)
      if (snapped) {
        const dirX = -snapped.direction.z
        const dirZ = snapped.direction.x
        const y = snapped.point.y + CROSS_SECTION_LINE_LIFT
        const left = new THREE.Vector3(
          snapped.point.x + dirX * halfWidth,
          y,
          snapped.point.z + dirZ * halfWidth,
        )
        const right = new THREE.Vector3(
          snapped.point.x - dirX * halfWidth,
          y,
          snapped.point.z - dirZ * halfWidth,
        )
        const prev = prevRef.current
        if (
          !prev ||
          prev.left.distanceToSquared(left) >= CROSS_SECTION_MOVE_EPSILON_SQ ||
          prev.right.distanceToSquared(right) >= CROSS_SECTION_MOVE_EPSILON_SQ
        ) {
          prevRef.current = { left, right }
          setCrossPoints([left, right])
          setCrossSectionMode('move')
        }

        // Show arrows for unclamped directions during drag.
        const canLeft = newS > lo + minGap + 0.0001
        const canRight = newS < hi - minGap - 0.0001
        updateArrows(
          snapped.point,
          snapped.direction.x,
          snapped.direction.z,
          canLeft,
          canRight,
          true,
        )
      }
      return
    }

    // Drag ended: clear the boundary index.
    if (dragBoundaryIndexRef.current !== null) {
      dragBoundaryIndexRef.current = null
    }

    // Normal hover, split, merge, and move logic.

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
      if (deleteMode) {
        // Delete mode: only allow deletions, no new splits.
        if (canAddSplitBoundary(splitBoundaries, s, totalLength)) {
          // Not near a boundary: nothing to delete.
          mode = 'none'
          closestBoundaryIndexRef.current = null
        } else {
          // Near a boundary: show the red delete indicator.
          mode = 'merge'
          closestBoundaryIndexRef.current = findClosestBoundaryIndex(splitBoundaries, s)
          hiddenSeamS = findClosestBoundary(splitBoundaries, s)
        }
      } else if (canAddSplitBoundary(splitBoundaries, s, totalLength)) {
        mode = 'valid'
        closestBoundaryIndexRef.current = null
      } else {
        // Move mode: show the white move indicator.
        mode = 'move'
        closestBoundaryIndexRef.current = findClosestBoundaryIndex(splitBoundaries, s)
        hiddenSeamS = findClosestBoundary(splitBoundaries, s)
      }
    } else {
      mode = 'none'
      closestBoundaryIndexRef.current = null
    }
    onSplitValidityChange(mode === 'valid')
    setCrossSectionMode(mode)

    // Clear arrows when not in move mode.
    if (mode !== 'move') clearArrows()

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

    if (mode === 'merge' || mode === 'move') {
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

      // Arrow indicators for move mode (hovering, not dragging).
      if (mode === 'move') {
        const sorted = [...splitBoundaries].sort((a, b) => a - b)
        const n = sorted.length
        const idx = findClosestBoundaryIndex(splitBoundaries, s)
        if (idx !== null) {
          const leftVal = sorted[(idx - 1 + n) % n]
          const rightVal = sorted[(idx + 1) % n]
          const cur = sorted[idx]
          const minGap = totalLength > 0 ? MIN_SEGMENT_LENGTH_M / totalLength : 0.001
          const canLeft = cur - leftVal > minGap || leftVal > cur
          const canRight = rightVal - cur > minGap || rightVal < cur
          updateArrows(
            snapped.point,
            snapped.direction.x,
            snapped.direction.z,
            canLeft,
            canRight,
            false,
          )
        }
      }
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

    // Icon outside the left endpoint.
    if (mode === 'valid' || mode === 'merge') {
      const cam = camera as THREE.PerspectiveCamera
      const dist = cam.position.distanceTo(left)
      const pxPerUnit = size.height / (2 * dist * Math.tan((cam.fov * Math.PI) / 360))
      const iconPos = left
        .clone()
        .add(new THREE.Vector3(dirX, 0, dirZ).normalize().multiplyScalar(14 / pxPerUnit))
      if (mode === 'valid') {
        setSplitIconPos(iconPos)
        if (deleteIconPos !== null) setDeleteIconPos(null)
      } else {
        setDeleteIconPos(iconPos)
        if (splitIconPos !== null) setSplitIconPos(null)
      }
    } else {
      if (splitIconPos !== null) setSplitIconPos(null)
      if (deleteIconPos !== null) setDeleteIconPos(null)
    }
  })

  // Render

  return (
    <>
      {/* Cross-section line. */}
      {crossPoints && crossPoints.length >= 2 && crossSectionMode !== 'none' && (
        <Line
          points={crossPoints}
          color={
            arrowState?.dragging
              ? CROSS_SECTION_VALID_COLOR
              : crossSectionMode === 'valid'
                ? CROSS_SECTION_VALID_COLOR
                : crossSectionMode === 'move'
                  ? CROSS_SECTION_MOVE_COLOR
                  : CROSS_SECTION_MERGE_COLOR
          }
          lineWidth={CROSS_SECTION_LINE_WIDTH}
        />
      )}

      {/* Drag arrowheads centered on the boundary midpoint,
           offset along the centerline tangent. */}
      {arrowState && (arrowState.showLeft || arrowState.showRight) && (
        <group position={arrowState.position}>
          {arrowState.showLeft && (
            <mesh
              position={[
                arrowState.tanX * -(arrowState.dragging ? 0.806 : 0.75),
                0.25,
                arrowState.tanZ * -(arrowState.dragging ? 0.806 : 0.75),
              ]}
              rotation={[-Math.PI / 2, 0, Math.atan2(arrowState.tanX, arrowState.tanZ)]}
              scale={arrowState.dragging ? [0.9, 0.9, 0.9] : [0.75, 0.75, 0.75]}
            >
              <bufferGeometry>
                <bufferAttribute
                  attach="attributes-position"
                  args={[new Float32Array([0, 0.75, 0, -0.5625, -0.375, 0, 0.5625, -0.375, 0]), 3]}
                />
              </bufferGeometry>
              <meshBasicMaterial
                color={arrowState.dragging ? CROSS_SECTION_VALID_COLOR : 'white'}
                side={THREE.DoubleSide}
                transparent
                opacity={arrowState.dragging ? 1 : 0.5}
                depthTest={false}
              />
            </mesh>
          )}
          {arrowState.showRight && (
            <mesh
              position={[
                arrowState.tanX * (arrowState.dragging ? 0.806 : 0.75),
                0.25,
                arrowState.tanZ * (arrowState.dragging ? 0.806 : 0.75),
              ]}
              rotation={[-Math.PI / 2, 0, Math.atan2(-arrowState.tanX, -arrowState.tanZ)]}
              scale={arrowState.dragging ? [0.9, 0.9, 0.9] : [0.75, 0.75, 0.75]}
            >
              <bufferGeometry>
                <bufferAttribute
                  attach="attributes-position"
                  args={[new Float32Array([0, 0.75, 0, -0.5625, -0.375, 0, 0.5625, -0.375, 0]), 3]}
                />
              </bufferGeometry>
              <meshBasicMaterial
                color={arrowState.dragging ? CROSS_SECTION_VALID_COLOR : 'white'}
                side={THREE.DoubleSide}
                transparent
                opacity={arrowState.dragging ? 1 : 0.5}
                depthTest={false}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Split icon at the left endpoint of the split line. */}
      {splitIconPos && (
        <Html
          position={[splitIconPos.x, splitIconPos.y, splitIconPos.z]}
          center
          zIndexRange={[100, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <ContentCutIcon sx={{ color: CROSS_SECTION_VALID_COLOR, fontSize: 18 }} />
        </Html>
      )}

      {/* Delete icon at the left endpoint of the merge line. */}
      {deleteIconPos && (
        <Html
          position={[deleteIconPos.x, deleteIconPos.y, deleteIconPos.z]}
          center
          zIndexRange={[100, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <DeleteForeverIcon sx={{ color: CROSS_SECTION_MERGE_COLOR, fontSize: 18 }} />
        </Html>
      )}
    </>
  )
})
