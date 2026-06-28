import { useRef, useState, useMemo, useCallback, useEffect, useLayoutEffect, Suspense } from 'react'
import type { MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import ThreeSixtyIcon from '@mui/icons-material/ThreeSixty'
import { ContactShadows, Html } from '@react-three/drei'
import { Toast } from '../alert/Toast'
import { enuPositionToThree } from './coords'
import { useTrackData } from '../../context/TrackDataContext'
import Box from '@mui/material/Box'
import { InfiniteGrid } from './InfiniteGrid'
import { CarModel } from './CarModel'
import { CarPoseDriver } from './CarPoseDriver'
import { createCarRenderPose, type CarRenderPose } from './carRenderPose'
import {
  DrivenPathRecorder,
  createDrivenPathBuffer,
  type DrivenPathBuffer,
} from './useDrivenPathRecorder'
import { DrivenPathLine } from './DrivenPathLine'
import { ConeModels, type ConeDatum } from './ConeModels'
import { EditableRacelineOverlay } from './EditableRacelineOverlay'
import { LoadingSpinner } from './LoadingSpinner'
import { CameraController, type CameraControllerHandle, type CameraMode } from './CameraController'
import { CameraViewMenu } from './CameraViewMenu'
import { TrackLines } from './TrackLines'
import { EditorCrossSection } from './EditorCrossSection'
import { EditorHudControls, type EditorMode } from './EditorHudControls'
import { SeamLines } from './SeamLines'
import { SegmentShading } from './SegmentShading'
import { buildConeBoundaryModel, type ConeBoundaryModel } from './coneBorders'
import { SegmentLabels } from './SegmentLabels'
import { hudControlColumnSx, hudIconButtonSx } from './hudStyles'
import {
  loadEditorSubMode,
  saveEditorSubMode,
  loadDrivenPathEnabled,
  saveDrivenPathEnabled,
} from './editorStateStorage'
import {
  clearHistory,
  pushHistory,
  undoHistory,
  redoHistory,
  type SegmentHistoryState,
} from './segmentHistory'
import { SegmentListPanel } from './SegmentListPanel'
import { SegmentParamPanel, type SegmentParamOverride } from './SegmentParamPanel'
import { ViewerParamPanel } from './ViewerParamPanel'
import { TelemetryHUD, type TelemetrySnapshot } from './TelemetryHUD'
import { LapTimer } from './LapTimer'
import {
  computeCumulativeLengths,
  createClosedLoopPoints,
  estimateTrackHalfWidth,
  getPointAndDirectionAtS,
} from './trackBorders'
import { addSplitBoundary, findSegmentContaining, removeSingleBoundary } from './trackSegments'
import type { Pose3D, Vec3 } from '../../zenoh/types'
import {
  AMBIENT_LIGHT_INTENSITY,
  CAMERA_FAR,
  CAMERA_NEAR,
  CENTERLINE_CLOSING_DISTANCE_EPSILON,
  DEFAULT_CAMERA_FOV,
  DEFAULT_CAMERA_POSITION,
  DIR_LIGHT_INTENSITY,
  DIR_LIGHT_POSITION,
  FOG_FAR,
  FOG_NEAR,
  FS_CONE_COLOR_ORANGE_BIG,
  GRID_DEFAULT_COLOR,
  GROUND_OFFSET_Y,
  HEMI_GROUND_COLOR,
  HEMI_INTENSITY,
  HEMI_SKY_COLOR,
  MERGE_ANIMATION_DURATION_MS,
  RACELINE_LINE_WIDTH,
  SCENE_BG,
  SHADOW_BLUR,
  SHADOW_FAR,
  SHADOW_OPACITY,
  SHADOW_RESOLUTION,
  SHADOW_SCALE,
  TONE_MAPPING_EXPOSURE,
} from '../../constants'
import {
  CHECKER_SQUARE_RENDER_ORDER,
  CHECKER_SQUARE_SIZE,
  CHECKER_SQUARE_THICKNESS,
  computeCheckerboardSquares,
} from './startFinishCheckerboard'
import './styles.css'

const halfWidthCache = new WeakMap<Vec3[], number>()

/**
 * Cone boundary models keyed by a fingerprint of cone starting positions.
 * Avoids rebuilding when only live positions change.
 */
const boundaryModelCache = new Map<string, ConeBoundaryModel | null>()

/** Point-to-segment squared distance (2D). */
function pointToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax
  const aby = by - ay
  const lenSq = abx * abx + aby * aby
  if (lenSq === 0) {
    const dx = px - ax
    const dy = py - ay
    return dx * dx + dy * dy
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * abx
  const cy = ay + t * aby
  const dx = px - cx
  const dy = py - cy
  return dx * dx + dy * dy
}

/** Point-in-polygon test via ray casting (2D). */
function pointInPolygon(px: number, py: number, poly: ArrayLike<number>): boolean {
  const n = poly.length >> 1
  let inside = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2],
      yi = poly[i * 2 + 1]
    const xj = poly[j * 2],
      yj = poly[j * 2 + 1]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** True when all raceline points lie inside the cone boundary polygon.
 *  Falls back to centerline-offset distance when unavailable. */
function isRacelineWithinBorders(
  raceline: Vec3[],
  centerline: Vec3[],
  halfWidth: number,
  coneBoundaries: ConeBoundaryModel | null,
): boolean {
  if (raceline.length === 0 || centerline.length < 2) return true

  if (coneBoundaries) {
    // Closed polygon: left (forward) + right (reversed) in the xz-plane.
    const left = coneBoundaries.left.points
    const right = coneBoundaries.right.points
    const poly: number[] = []
    for (let i = 0; i < left.length; i++) {
      poly.push(left[i].x, left[i].z)
    }
    for (let i = right.length - 1; i >= 0; i--) {
      poly.push(right[i].x, right[i].z)
    }

    for (const rp of raceline) {
      // ENU (x, y) to three.js (x, z = -y)
      if (!pointInPolygon(rp.x, -rp.y, poly)) return false
    }
    return true
  }

  // Fallback: centerline-offset distance.
  const n = centerline.length
  const threshSq = halfWidth * halfWidth
  for (const rp of raceline) {
    let minSq = Infinity
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const dSq = pointToSegmentSq(
        rp.x,
        rp.y,
        centerline[i].x,
        centerline[i].y,
        centerline[j].x,
        centerline[j].y,
      )
      if (dSq < minSq) minSq = dSq
    }
    if (minSq > threshSq) return false
  }
  return true
}

interface ThreeDSceneProps {
  fixedMode: 'viewer' | 'editor'
  carPoseRef: MutableRefObject<Pose3D | null>
  controlCmdRef: MutableRefObject<{ steering: number; throttle: number; brake: number } | null>
  cones: ConeDatum[]
  centerline: Vec3[]
  laps: number
  dooCounter: number
  resetGeneration: number
  telemetry: TelemetrySnapshot | null
  simTimeSecRef: MutableRefObject<number>
  invalidateRef: MutableRefObject<(() => void) | null>
}

export function ThreeDScene({
  fixedMode,
  carPoseRef,
  controlCmdRef,
  cones,
  centerline,
  laps,
  dooCounter,
  resetGeneration,
  telemetry,
  simTimeSecRef,
  invalidateRef,
}: ThreeDSceneProps) {
  const { t } = useTranslation()
  const ctx = useTrackData()

  // Shared smoothed car pose (three.js space). CarPoseDriver damps it toward the
  // raw odometry each frame; the car mesh and the chase camera both read it.
  const carRenderPoseRef = useRef<CarRenderPose>(createCarRenderPose())

  const cameraRef = useRef<CameraControllerHandle>(null)
  const currentSRef = useRef<number | null>(null)
  const hoveredSegmentIndexRef = useRef<number | null>(null)
  const isCurrentSplitValidRef = useRef(false)
  const closestBoundaryIndexRef = useRef<number | null>(null)

  // Editor sub-mode, persisted per view. EditorMode type imported from EditorHudControls.
  const [editorMode, setEditorMode] = useState<EditorMode>(
    () => (loadEditorSubMode() as EditorMode) ?? 'select-edit',
  )
  const [drivenPathEnabled, setDrivenPathEnabled] = useState(() => loadDrivenPathEnabled())
  const drivenPathBufferRef = useRef<DrivenPathBuffer>(createDrivenPathBuffer())

  // Pause render loop when tab is hidden. Demand mode renders only on invalidate().
  const [docHidden, setDocHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  )
  useEffect(() => {
    const onVisibility = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  const { refreshOptimizerStatus } = ctx

  // Persist the editor sub-mode on change.
  useEffect(() => {
    if (fixedMode === 'editor') {
      saveEditorSubMode(editorMode)
    }
  }, [editorMode, fixedMode])

  // Persist driven-path toggle across panel switches / page reloads.
  useEffect(() => {
    saveDrivenPathEnabled(drivenPathEnabled)
  }, [drivenPathEnabled])

  useEffect(() => {
    if (fixedMode === 'editor') {
      void refreshOptimizerStatus()
    }
  }, [fixedMode, refreshOptimizerStatus])

  // Success toast for the Apply button.
  const [applySuccess, setApplySuccess] = useState(false)

  // Undo / redo history for segment editor operations.
  const [history, setHistory] = useState<SegmentHistoryState>(clearHistory)

  /** Current state snapshot for undo/redo. */
  const currentSnapshot = useCallback(
    () => ({
      json: ctx.getCurrentSegmentOverrideJson(),
      selectedSegmentIndex: ctx.selectedSegmentIndex,
    }),
    [ctx],
  )

  const [hoveredSegmentIndex, setHoveredSegmentIndex] = useState<number | null>(null)
  const [listHoveredSegmentIndex, setListHoveredSegmentIndex] = useState<number | null>(null)
  const [hiddenSeamS, setHiddenSeamS] = useState<number | null>(null)
  const [editingSegmentIndex, setEditingSegmentIndex] = useState<number | null>(null)
  const [optimizerMenuAnchor, setOptimizerMenuAnchor] = useState<HTMLElement | null>(null)
  const [resetMenuAnchor, setResetMenuAnchor] = useState<HTMLElement | null>(null)
  const [foldOpen, setFoldOpen] = useState(false)
  const [foldHover, setFoldHover] = useState(false)
  /** Boundary s at drag start. Read by EditorCrossSection in useFrame. */
  const dragRef = useRef<number | null>(null)
  /** Pre-drag snapshot for undo. */
  const dragStartSnapshotRef = useRef<ReturnType<typeof currentSnapshot> | null>(null)
  /** Last drag position. Committed by commitBoundaryMove. */
  const dragPendingRef = useRef<{ boundaryIndex: number; newS: number } | null>(null)
  /** True while a boundary drag is active. */
  const [dragActive, setDragActive] = useState(false)

  // ---- raceline sector editing state ----
  const [sectorStartIndex, setSectorStartIndex] = useState<number | null>(null)
  const [sectorEndIndex, setSectorEndIndex] = useState<number | null>(null)
  const draggingRacelineRef = useRef(false)
  const dragAnchorRef = useRef<THREE.Vector3 | null>(null)
  const lastDragPointRef = useRef<THREE.Vector3 | null>(null)
  const sectorIndicesRef = useRef<number[] | null>(null)
  const sectorOriginalRef = useRef<Vec3[] | null>(null)
  const sectorDraftRef = useRef<Vec3[] | null>(null)
  const [racelineDragActive, setRacelineDragActive] = useState(false)
  const [showInvalidX, setShowInvalidX] = useState(false)
  const [invalidXPosition, setInvalidXPosition] = useState<THREE.Vector3 | null>(null)
  const invalidXTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ---- raceline undo/redo ----
  type RacelineHistoryState = { past: Vec3[][]; future: Vec3[][] }
  const [racelineHistory, setRacelineHistory] = useState<RacelineHistoryState>({
    past: [],
    future: [],
  })

  const [mergeAnimation, setMergeAnimation] = useState<{
    position: THREE.Vector3
    id: number
  } | null>(null)
  const mergeAnimIdRef = useRef(0)
  const mergeAnimActiveRef = useRef(false)
  const mergeAnimTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (mergeAnimTimeoutRef.current !== null) {
        clearTimeout(mergeAnimTimeoutRef.current)
        mergeAnimTimeoutRef.current = null
      }
    }
  }, [])

  const segments = ctx.segments
  const selectedSegmentIndex = ctx.selectedSegmentIndex

  const handleSegmentOverrideChange = useCallback(
    (paramName: string, override: SegmentParamOverride) => {
      if (selectedSegmentIndex === null) return
      setHistory((prev) => pushHistory(prev, currentSnapshot()))
      ctx.handleOverrideChange(ctx.segmentNames[selectedSegmentIndex], paramName, override)
    },
    [ctx, selectedSegmentIndex, currentSnapshot],
  )

  const isSelectEdit = fixedMode === 'editor' && editorMode === 'select-edit'
  const isDeleteMode = fixedMode === 'editor' && editorMode === 'delete'
  const isEditRaceline = fixedMode === 'editor' && editorMode === 'edit-raceline'
  // Always-current copy for the native capture listener.
  const editorModeRef = useRef(editorMode)
  useEffect(() => {
    editorModeRef.current = editorMode
  })

  // Commit the stashed boundary move on drag-end.
  const commitBoundaryMove = useCallback(() => {
    const pending = dragPendingRef.current
    dragPendingRef.current = null
    if (!pending) return

    const { boundaryIndex, newS } = pending
    ctx.markDirty()
    ctx.setSplitBoundaries((prev) => {
      const sorted = [...prev].sort((a, b) => a - b)
      const oldS = sorted[boundaryIndex]
      if (oldS === undefined) return prev

      const oldKey = oldS.toFixed(9)
      const name = ctx.nameMapRef.current.get(oldKey)
      if (name) {
        ctx.nameMapRef.current.set(newS.toFixed(9), name)
        if (newS.toFixed(9) !== oldKey) {
          ctx.nameMapRef.current.delete(oldKey)
        }
      }

      sorted[boundaryIndex] = newS
      return sorted
    })
  }, [ctx])

  // Drag-end tear-down: commit boundary move, clear refs, push pre-drag snapshot.
  const endBoundaryDrag = useCallback(() => {
    commitBoundaryMove()
    setDragActive(false)
    const snap = dragStartSnapshotRef.current
    dragRef.current = null
    dragStartSnapshotRef.current = null
    if (snap) {
      setHistory((prev) => pushHistory(prev, snap))
    }
  }, [commitBoundaryMove])

  // Capture-phase pointerdown on canvas. Fires before OrbitControls.
  useEffect(() => {
    const canvas = document.querySelector('canvas')
    if (!canvas) return

    const onPointerDown = (e: PointerEvent) => {
      if (editorModeRef.current === 'edit-raceline') return
      if (editorModeRef.current !== 'split-move' || e.button !== 0 || mergeAnimActiveRef.current) {
        return
      }
      const s = currentSRef.current
      if (s === null || isCurrentSplitValidRef.current) return

      const sorted = [...ctx.splitBoundaries].sort((a, b) => a - b)
      const hiddenSeamS =
        closestBoundaryIndexRef.current !== null
          ? sorted[closestBoundaryIndexRef.current]
          : undefined
      if (hiddenSeamS === undefined) return

      cameraRef.current?.setOrbitEnabled(false)
      setDragActive(true)
      dragRef.current = hiddenSeamS
      dragStartSnapshotRef.current = currentSnapshot()
    }

    // pointerup is the normal terminator. pointercancel and window blur
    // handle releases missed by the page (pointer outside window, OS gesture
    // takeover, tab switch). Without them the deferred commit never runs.
    const onDragEnd = () => {
      if (dragRef.current === null) return
      endBoundaryDrag()
    }

    canvas.addEventListener('pointerdown', onPointerDown, { capture: true })
    window.addEventListener('pointerup', onDragEnd)
    window.addEventListener('pointercancel', onDragEnd)
    window.addEventListener('blur', onDragEnd)
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown, { capture: true })
      window.removeEventListener('pointerup', onDragEnd)
      window.removeEventListener('pointercancel', onDragEnd)
      window.removeEventListener('blur', onDragEnd)
    }
  }, [ctx, fixedMode, currentSnapshot, endBoundaryDrag])

  // Reset-to-centerline requires a live connection (optimizerStatus non-null),
  // not a healthy optimizer backend.
  const racelineResetAvailable =
    centerline.length >= 2 && ctx.optimizerStatusRef.current !== null && !ctx.optimizerBusy
  const optimizerAvailable =
    !ctx.optimizerBusy &&
    ctx.optimizerStatusRef.current?.available === true &&
    ctx.getOptimizerTrackJson() !== null
  // Open the menu when either optimizing or resetting is possible, so reset stays
  // reachable while the optimizer backend is unavailable.
  const optimizerMenuAvailable = optimizerAvailable || racelineResetAvailable
  const optimizerDisabledReason = ctx.optimizerBusy
    ? t('threeDVisualization.racelineOptimizationInProgress')
    : t('threeDVisualization.racelineOptimizerUnavailable')

  const lapProgress = laps >= 0 ? laps - Math.floor(laps) : -1

  const totalLength = useMemo(() => computeCenterlineLength(centerline), [centerline])

  const halfWidth = useMemo(() => {
    const cached = halfWidthCache.get(centerline)
    if (cached !== undefined) return cached
    const value = estimateTrackHalfWidth(centerline, cones)
    if (centerline.length >= 2 && cones.length >= 3) {
      halfWidthCache.set(centerline, value)
    }
    return value
  }, [centerline, cones])

  // Cone boundary model cached by a fingerprint of static starting positions.
  // Cone array identity changes per frame; starting positions are stable.
  const coneBoundaries = useMemo<ConeBoundaryModel | null>(() => {
    if (centerline.length < 2 || cones.length < 3) {
      boundaryModelCache.clear()
      return null
    }
    // Build key from stable starting positions. Cache hit guards expensive spline build.
    const parts: string[] = []
    for (const c of cones) {
      const sp = c.startingPosition
      if (c.color === FS_CONE_COLOR_ORANGE_BIG) continue
      if (!Number.isFinite(sp.x) || !Number.isFinite(sp.y)) continue
      parts.push(`${Math.round(sp.x * 1000)},${Math.round(sp.y * 1000)},${c.color}`)
    }
    parts.sort()
    const key = parts.join('|') + '|cl' + String(centerline.length)
    const cached = boundaryModelCache.get(key)
    if (cached !== undefined) return cached
    const model = buildConeBoundaryModel(centerline, cones)
    boundaryModelCache.set(key, model)
    return model
  }, [cones, centerline])

  // Start/finish line endpoints from big orange cones (viewer uses FSDS color scheme).
  const sfData = useMemo(() => {
    const noSf = {
      startFinishLinePoints: null as [THREE.Vector3, THREE.Vector3] | null,
      sfOriginS: 0,
    }

    if (centerline.length < 2 || halfWidth <= 0) return noSf

    const bigOranges = cones.filter((c) => c.color === FS_CONE_COLOR_ORANGE_BIG)
    if (bigOranges.length < 2) return noSf

    // Centroid of big-orange cone starting positions.
    let midX = 0
    let midY = 0
    for (const c of bigOranges) {
      midX += c.startingPosition.x
      midY += c.startingPosition.y
    }
    midX /= bigOranges.length
    midY /= bigOranges.length

    // Closest centerline point.
    let bestIdx = 0
    let bestDist = Number.POSITIVE_INFINITY
    for (let i = 0; i < centerline.length; i++) {
      const dx = centerline[i].x - midX
      const dy = centerline[i].y - midY
      const d = dx * dx + dy * dy
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }

    // Forward direction at closest point.
    const prev = centerline[(bestIdx - 1 + centerline.length) % centerline.length]
    const nxt = centerline[(bestIdx + 1) % centerline.length]
    const fx = nxt.x - prev.x
    const fy = nxt.y - prev.y
    const fLen = Math.sqrt(fx * fx + fy * fy)
    if (fLen < 1e-6) return noSf

    const ux = fx / fLen
    const uz = -fy / fLen
    const perpX = -uz
    const perpZ = ux

    const cx = centerline[bestIdx].x
    const cz = -centerline[bestIdx].y

    const y = 0.02
    const left = new THREE.Vector3(cx + perpX * halfWidth, y, cz + perpZ * halfWidth)
    const right = new THREE.Vector3(cx - perpX * halfWidth, y, cz - perpZ * halfWidth)

    // Normalized arclength of the start/finish line on the centerline.
    const pts = createClosedLoopPoints(centerline.map((p) => enuPositionToThree(p)))
    const cumLens = computeCumulativeLengths(pts)
    const totalLen = cumLens[cumLens.length - 1]
    const sfOriginS = totalLen > 0 ? cumLens[bestIdx] / totalLen : 0

    return { startFinishLinePoints: [left, right] as [THREE.Vector3, THREE.Vector3], sfOriginS }
  }, [centerline, cones, halfWidth])

  // Checkerboard squares along the start/finish line in the viewer.
  const startFinishCheckerboard = useMemo(() => {
    if (!sfData.startFinishLinePoints) return null
    return computeCheckerboardSquares(sfData.startFinishLinePoints, CHECKER_SQUARE_SIZE)
  }, [sfData])

  const activeSegmentIndex = useMemo(() => {
    if (lapProgress < 0 || segments.length === 0) return null
    // Convert from SF-line-relative (FSDS laps) to vertex-0-relative (segment boundaries).
    const adjustedProgress = (lapProgress + sfData.sfOriginS) % 1.0
    const found = findSegmentContaining(segments, adjustedProgress)
    return found?.index ?? null
  }, [lapProgress, segments, sfData.sfOriginS])

  const [cameraMode, setCameraMode] = useState<CameraMode>('free')

  const handleCameraModeChange = useCallback((mode: CameraMode) => {
    setCameraMode(mode)
  }, [])

  const handleReCenter = useCallback(() => {
    cameraRef.current?.recenter()
  }, [])

  const handleSplit = useCallback(
    (s: number) => {
      const found = findSegmentContaining(ctx.segments, s)
      const oldName = found ? ctx.segmentNames[found.index] : undefined
      const oldOverrides = oldName ? ctx.segmentOverrides[oldName] : undefined

      setHistory((prev) => pushHistory(prev, currentSnapshot()))
      ctx.markDirty()
      ctx.setSelectedSegmentIndex(null)

      if (oldName && found) {
        // Name the two new segments after the original with _a / _b suffixes
        // and copy overrides to both.
        ctx.setSplitBoundaries((prev) => {
          const next = addSplitBoundary(prev, s, totalLength)
          const sorted = [...next].sort((a, b) => a - b)
          const oldS0 = ctx.segments[found.index]?.s0
          const newBoundaryIdx = sorted.indexOf(s)
          if (oldS0 !== undefined && newBoundaryIdx >= 0) {
            const s0A = oldS0
            const s0B = s
            ctx.nameMapRef.current.set(s0A.toFixed(9), `${oldName}_a`)
            ctx.nameMapRef.current.set(s0B.toFixed(9), `${oldName}_b`)
            ctx.bumpNameVersion()
            if (oldOverrides) {
              ctx.setSegmentOverrides((prev) => ({
                ...prev,
                [`${oldName}_a`]: { ...oldOverrides },
                [`${oldName}_b`]: { ...oldOverrides },
              }))
            }
          }
          return next
        })
      } else {
        ctx.setSplitBoundaries((prev) => addSplitBoundary(prev, s, totalLength))
      }
    },
    [ctx, totalLength, currentSnapshot],
  )

  const handleRemoveBoundary = useCallback(
    (boundaryIndex: number) => {
      setHistory((prev) => pushHistory(prev, currentSnapshot()))
      ctx.markDirty()
      ctx.setSelectedSegmentIndex(null)
      ctx.setSplitBoundaries((prev) => {
        // Compute the 3D position of the removed boundary for the merge animation.
        const sorted = [...prev].sort((a, b) => a - b)
        const boundaryS = sorted[boundaryIndex]
        if (boundaryS !== undefined && centerline.length >= 2) {
          const pts = createClosedLoopPoints(centerline.map((p) => enuPositionToThree(p)))
          const cumLens = computeCumulativeLengths(pts)
          const totalLen = cumLens[cumLens.length - 1]
          const pds = getPointAndDirectionAtS(pts, cumLens, totalLen, boundaryS)
          if (pds) {
            const id = ++mergeAnimIdRef.current
            mergeAnimActiveRef.current = true
            setMergeAnimation({ position: pds.point.clone(), id })
            if (mergeAnimTimeoutRef.current !== null) {
              clearTimeout(mergeAnimTimeoutRef.current)
            }
            mergeAnimTimeoutRef.current = setTimeout(() => {
              mergeAnimTimeoutRef.current = null
              mergeAnimActiveRef.current = false
              setMergeAnimation((cur) => (cur?.id === id ? null : cur))
            }, MERGE_ANIMATION_DURATION_MS)
          }
        }
        return removeSingleBoundary(prev, boundaryIndex)
      })
    },
    [centerline, ctx, currentSnapshot],
  )

  const handleHoveredSegmentChange = useCallback((index: number | null) => {
    hoveredSegmentIndexRef.current = index
    setHoveredSegmentIndex(index)
  }, [])

  /** Stashes the current drag position per frame during boundary drag. */
  // Write drag position to ref directly, bypassing setState.
  const handleMoveBoundary = useCallback((boundaryIndex: number, newS: number) => {
    dragPendingRef.current = { boundaryIndex, newS }
  }, [])

  const handleSplitValidityChange = useCallback((isValid: boolean) => {
    isCurrentSplitValidRef.current = isValid
  }, [])

  const handleListHover = useCallback((index: number | null) => {
    setListHoveredSegmentIndex(index)
  }, [])

  // Bidirectional highlight: list hover takes priority over 3D hover.
  const effectiveHoveredIndex = listHoveredSegmentIndex ?? hoveredSegmentIndex

  const handleHiddenSeamChange = useCallback((boundaryS: number | null) => {
    setHiddenSeamS(boundaryS)
  }, [])

  // Select a segment (no edit). Used by 3D left-click / right-click.
  const handleSelectSegment = useCallback(
    (index: number) => {
      if (ctx.selectedSegmentIndex === index) return // already selected
      ctx.setSelectedSegmentIndex(index)
      setEditingSegmentIndex(null)
    },
    [ctx],
  )

  // List-only: first click selects, second click on the same entry edits.
  const handleListSelect = useCallback(
    (index: number) => {
      if (ctx.selectedSegmentIndex === index) {
        setEditingSegmentIndex(index)
      } else {
        ctx.setSelectedSegmentIndex(index)
        setEditingSegmentIndex(null)
      }
    },
    [ctx],
  )

  const handleStopEditing = useCallback(() => {
    setEditingSegmentIndex(null)
  }, [])

  // ---- raceline editing callbacks ----

  const pickClosestRacelineIndex = useCallback(
    (point: THREE.Vector3) => {
      let bestIdx = 0
      let bestDist = Infinity
      const raceline = ctx.raceline
      // point is in three.js space: (x, _, z) → ENU (x, -z)
      const enuX = point.x
      const enuY = -point.z
      for (let i = 0; i < raceline.length; i++) {
        const dx = raceline[i].x - enuX
        const dy = raceline[i].y - enuY
        const d = dx * dx + dy * dy
        if (d < bestDist) {
          bestDist = d
          bestIdx = i
        }
      }
      return bestIdx
    },
    [ctx.raceline],
  )

  const handleRacelinePointerDown = useCallback(
    (point: THREE.Vector3) => {
      if (!isEditRaceline) return
      const idx = pickClosestRacelineIndex(point)

      if (sectorStartIndex === null) {
        setSectorStartIndex(idx)
        return
      }
      if (sectorEndIndex === null) {
        setSectorEndIndex(idx)
        return
      }
      // Start drag.
      sectorOriginalRef.current = ctx.raceline.map((p) => ({ ...p }))
      draggingRacelineRef.current = true
      dragAnchorRef.current = point.clone()
      lastDragPointRef.current = point.clone()
      sectorDraftRef.current = null
      setRacelineDragActive(true)
      invalidateRef.current?.()
    },
    [
      isEditRaceline,
      sectorStartIndex,
      sectorEndIndex,
      ctx.raceline,
      pickClosestRacelineIndex,
      invalidateRef,
    ],
  )

  const bendRacelineSector = useCallback(
    (dx: number, dy: number) => {
      const original = sectorOriginalRef.current
      const raceline = ctx.raceline
      if (!original || original.length !== raceline.length) return

      const start = sectorStartIndex
      const end = sectorEndIndex
      if (start === null || end === null || start === end) return

      const length = raceline.length
      const forward: number[] = []
      for (let i = start; i !== end; i = (i + 1) % length) forward.push(i)
      forward.push(end)
      const backward: number[] = []
      for (let i = start; i !== end; i = (i - 1 + length) % length) backward.push(i)
      backward.push(end)
      const shorter = backward.length < forward.length ? backward : forward
      if (shorter.length < 2) return

      const count = shorter.length
      const protectsBoundaryNeighbors = count >= 6
      const gain = 16 // SECTOR_BEND_WEIGHT_GAIN

      // Displace from pre-drag original, never cumulative.
      const next = raceline.map((p) => ({ ...p }))
      for (let localIndex = 0; localIndex < count; localIndex++) {
        const pi = shorter[localIndex]
        const t = localIndex / (count - 1)
        const isBoundaryNeighbor = localIndex === 1 || localIndex === count - 2
        const weight =
          protectsBoundaryNeighbors && isBoundaryNeighbor ? 0 : gain * t * t * (1 - t) * (1 - t)
        next[pi].x = original[pi].x + dx * weight
        next[pi].y = original[pi].y + dy * weight
      }

      // Smoothing pass (matches TrackEditorScene).
      const smoothed = next.map((p) => ({ ...p }))
      for (let localIndex = 1; localIndex < count - 1; localIndex++) {
        if (protectsBoundaryNeighbors && (localIndex === 1 || localIndex === count - 2)) continue
        const pi = shorter[localIndex]
        const pp = shorter[localIndex - 1]
        const pn = shorter[localIndex + 1]
        const ax = (next[pp].x + next[pn].x) / 2
        const ay = (next[pp].y + next[pn].y) / 2
        smoothed[pi].x = (next[pi].x + ax) / 2
        smoothed[pi].y = (next[pi].y + ay) / 2
      }

      sectorDraftRef.current = smoothed
      ctx.updateRaceline(smoothed)
      invalidateRef.current?.()
    },
    [ctx, sectorStartIndex, sectorEndIndex, invalidateRef],
  )

  const endRacelineDrag = useCallback(() => {
    if (!draggingRacelineRef.current) return
    draggingRacelineRef.current = false
    setRacelineDragActive(false)

    const original = sectorOriginalRef.current
    const draft = sectorDraftRef.current
    const lastPoint = lastDragPointRef.current?.clone() ?? null

    dragAnchorRef.current = null
    lastDragPointRef.current = null
    sectorIndicesRef.current = null
    sectorOriginalRef.current = null
    sectorDraftRef.current = null

    if (!original || !draft) {
      setSectorStartIndex(null)
      setSectorEndIndex(null)
      return
    }

    // All raceline points must stay inside the fitted track boundaries.
    const withinBorders = isRacelineWithinBorders(draft, centerline, halfWidth, coneBoundaries)

    if (!withinBorders) {
      // Revert.
      ctx.updateRaceline(original)
      sectorDraftRef.current = null
      sectorOriginalRef.current = null
      // Flash red X.
      if (lastPoint) {
        const xPos = new THREE.Vector3(lastPoint.x, 0.1, lastPoint.z)
        setInvalidXPosition(xPos)
        setShowInvalidX(true)
        if (invalidXTimerRef.current !== null) clearTimeout(invalidXTimerRef.current)
        invalidXTimerRef.current = setTimeout(() => {
          setShowInvalidX(false)
          setInvalidXPosition(null)
          invalidXTimerRef.current = null
        }, 500)
      }
      // Error toast.
      ctx.setOptimizerToast({
        severity: 'error',
        message: t('threeDVisualization.racelineEditInvalid'),
      })
    } else {
      // Push pre-drag state to undo stack.
      setRacelineHistory((prev) => ({
        past: [...prev.past, original],
        future: [],
      }))
    }

    setSectorStartIndex(null)
    setSectorEndIndex(null)
    invalidateRef.current?.()
  }, [centerline, halfWidth, coneBoundaries, ctx, t, invalidateRef])

  const handleRacelinePointerMove = useCallback(
    (point: THREE.Vector3) => {
      if (!draggingRacelineRef.current || !dragAnchorRef.current) return
      lastDragPointRef.current = point.clone()
      const dx = point.x - dragAnchorRef.current.x
      const dy = dragAnchorRef.current.z - point.z
      if (dx === 0 && dy === 0) return
      bendRacelineSector(dx, dy)
    },
    [bendRacelineSector],
  )

  // ---- raceline undo/redo ----

  const handleRacelineUndo = useCallback(() => {
    if (racelineHistory.past.length === 0) return
    const prev = racelineHistory.past[racelineHistory.past.length - 1]
    const current = ctx.raceline.map((p) => ({ ...p }))
    setRacelineHistory((state) => ({
      past: state.past.slice(0, -1),
      future: [current, ...state.future],
    }))
    ctx.updateRaceline(prev)
    invalidateRef.current?.()
  }, [racelineHistory, ctx, invalidateRef])

  const handleRacelineRedo = useCallback(() => {
    if (racelineHistory.future.length === 0) return
    const next = racelineHistory.future[0]
    const current = ctx.raceline.map((p) => ({ ...p }))
    setRacelineHistory((state) => ({
      past: [...state.past, current],
      future: state.future.slice(1),
    }))
    ctx.updateRaceline(next)
    invalidateRef.current?.()
  }, [racelineHistory, ctx, invalidateRef])

  // ---- mode cleanup ----

  // Wraps setEditorMode to clean up raceline-editing state inline
  // instead of from within a useEffect.
  const handleChangeEditorMode = useCallback((mode: EditorMode) => {
    if (editorModeRef.current === 'edit-raceline' && mode !== 'edit-raceline') {
      setSectorStartIndex(null)
      setSectorEndIndex(null)
      draggingRacelineRef.current = false
      dragAnchorRef.current = null
      lastDragPointRef.current = null
      sectorIndicesRef.current = null
      sectorOriginalRef.current = null
      sectorDraftRef.current = null
      setRacelineDragActive(false)
      setShowInvalidX(false)
      setInvalidXPosition(null)
      if (invalidXTimerRef.current !== null) {
        clearTimeout(invalidXTimerRef.current)
        invalidXTimerRef.current = null
      }
    }
    setEditorMode(mode)
  }, [])

  /** Clear raceline sector selection on missed pointer. */
  const handleCanvasPointerMissed = useCallback(() => {
    if (
      isEditRaceline &&
      (sectorStartIndex !== null || sectorEndIndex !== null) &&
      !draggingRacelineRef.current
    ) {
      setSectorStartIndex(null)
      setSectorEndIndex(null)
      invalidateRef.current?.()
    }
  }, [isEditRaceline, sectorStartIndex, sectorEndIndex, invalidateRef])

  const wasDraggingAtDownRef = useRef(false)

  // Undo and redo handlers.
  const handleUndo = useCallback(() => {
    if (editorMode === 'edit-raceline') {
      handleRacelineUndo()
      return
    }
    const result = undoHistory(history, currentSnapshot())
    if (!result) return
    setHistory(result.history)
    ctx.hydrateSegmentOverrides(result.restored.json)
    ctx.setSelectedSegmentIndex(result.restored.selectedSegmentIndex)
    ctx.markDirty()
  }, [editorMode, history, currentSnapshot, ctx, handleRacelineUndo])

  const handleRedo = useCallback(() => {
    if (editorMode === 'edit-raceline') {
      handleRacelineRedo()
      return
    }
    const result = redoHistory(history, currentSnapshot())
    if (!result) return
    setHistory(result.history)
    ctx.hydrateSegmentOverrides(result.restored.json)
    ctx.setSelectedSegmentIndex(result.restored.selectedSegmentIndex)
    ctx.markDirty()
  }, [editorMode, history, currentSnapshot, ctx, handleRacelineRedo])

  // Apply button handler: flush, show success toast on completion.
  const applyFlushRequestedRef = useRef(false)
  const handleApply = useCallback(async () => {
    applyFlushRequestedRef.current = true
    await ctx.flushSegmentOverrides()
  }, [ctx])

  // Detect successful apply: dirty cleared, no errors after flush.
  useEffect(() => {
    if (
      applyFlushRequestedRef.current &&
      !ctx.segmentOverridesSaving &&
      !ctx.segmentOverridesDirty &&
      !ctx.segmentSaveError
    ) {
      applyFlushRequestedRef.current = false
      // Flushed state becomes the new undo baseline.
      // Defer setState calls to run after the effect completes.
      requestAnimationFrame(() => {
        setHistory(clearHistory())
        setApplySuccess(true)
      })
    }
  }, [ctx.segmentOverridesSaving, ctx.segmentOverridesDirty, ctx.segmentSaveError])

  const editorModeLabel = isSplitMerge
    ? t('threeDVisualization.editorModeSplitMerge')
    : t('threeDVisualization.editorModeSelectEdit')

  // Re-center resets the active camera mode to its starting view; it sits at the
  // bottom of whichever control column is active, in every mode.
  const recenterButton = (
    <Tooltip title={t('threeDVisualization.recenterCamera')} placement="left">
      <IconButton onClick={handleReCenter} size="small" sx={hudIconButtonSx}>
        <CenterFocusStrongIcon />
      </IconButton>
    </Tooltip>
  )

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        bgcolor: SCENE_BG,
      }}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement)?.tagName === 'CANVAS' && (e.button === 0 || e.button === 2)) {
          wasDraggingAtDownRef.current = cameraRef.current?.wasDragging ?? false
        }
      }}
      onMouseUp={(e) => {
        // End boundary drag. Commit regardless of cursor position or orbit state.
        if (dragRef.current !== null) {
          endBoundaryDrag()
          cameraRef.current?.clearDrag()
          return
        }

        // If OrbitControls started a drag since before this mousedown,
        // this is an orbit release: never split or remove.
        const dragged = (cameraRef.current?.wasDragging ?? false) !== wasDraggingAtDownRef.current
        cameraRef.current?.clearDrag()
        if (dragged) return
        if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return

        if (fixedMode === 'editor') {
          if (!isSelectEdit && !isEditRaceline) {
            if (e.button === 0 && !mergeAnimActiveRef.current) {
              const s = currentSRef.current
              const segIdx = hoveredSegmentIndexRef.current
              if (s !== null && segIdx !== null) {
                if (isCurrentSplitValidRef.current) {
                  handleSplit(s)
                } else if (isDeleteMode) {
                  const boundaryIndex = closestBoundaryIndexRef.current
                  if (boundaryIndex !== null) {
                    handleRemoveBoundary(boundaryIndex)
                  }
                }
              }
            }
          } else if (isSelectEdit) {
            if (e.button === 0) {
              const segIdx = hoveredSegmentIndexRef.current
              if (segIdx !== null) {
                handleSelectSegment(segIdx)
              } else if (ctx.selectedSegmentIndex !== null) {
                ctx.setSelectedSegmentIndex(null)
              }
            }
          }
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
      }}
    >
      <Canvas
        // Cap device pixel ratio at 1.5. The scene is fragment-heavy.
        dpr={[1, 1.5]}
        frameloop={docHidden ? 'never' : 'demand'}
        onPointerMissed={handleCanvasPointerMissed}
        gl={{
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: TONE_MAPPING_EXPOSURE,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        camera={{
          position: DEFAULT_CAMERA_POSITION,
          fov: DEFAULT_CAMERA_FOV,
          near: CAMERA_NEAR,
          far: CAMERA_FAR,
        }}
        style={{ display: 'block', height: '100%', width: '100%' }}
      >
        {/* Defer all rendering until GLB assets are loaded. */}
        <InvalidateBridge invalidateRef={invalidateRef} />
        <Suspense fallback={<LoadingSpinner />}>
          {/* First useFrame in the tree: updates the shared smoothed car pose
              before the car mesh and chase camera read it the same frame. */}
          <CarPoseDriver sourceRef={carPoseRef} renderRef={carRenderPoseRef} />
          <DrivenPathRecorder
            carRenderPoseRef={carRenderPoseRef}
            bufferRef={drivenPathBufferRef}
            laps={laps}
            resetGeneration={resetGeneration}
            enabled
          />
          <fog attach="fog" args={[SCENE_BG, FOG_NEAR, FOG_FAR]} />

          <hemisphereLight args={[HEMI_SKY_COLOR, HEMI_GROUND_COLOR, HEMI_INTENSITY]} />
          <directionalLight position={DIR_LIGHT_POSITION} intensity={DIR_LIGHT_INTENSITY} />
          <ambientLight intensity={AMBIENT_LIGHT_INTENSITY} />

          <group position={[0, GROUND_OFFSET_Y, 0]}>
            <InfiniteGrid size1={1} size2={5} color={GRID_DEFAULT_COLOR} distance={200} />
          </group>

          <ContactShadows
            position={[0, 0, 0]}
            scale={SHADOW_SCALE}
            far={SHADOW_FAR}
            blur={SHADOW_BLUR}
            opacity={SHADOW_OPACITY}
            color="#000000"
            resolution={SHADOW_RESOLUTION}
          />

          {/* Viewer mode: racecar + track cones + seam lines + active segment */}
          {fixedMode === 'viewer' && (
            <>
              <ConeModels cones={cones} />
              <CarModel renderPoseRef={carRenderPoseRef} controlCmdRef={controlCmdRef} />
              {drivenPathEnabled && <DrivenPathLine bufferRef={drivenPathBufferRef} enabled />}
              {centerline.length >= 2 && (
                <>
                  <TrackLines
                    centerlinePoints={centerline}
                    racelinePoints={ctx.visibleRaceline}
                    halfWidth={halfWidth}
                    showBorders={false}
                    coneBoundaries={coneBoundaries}
                    racelineLineWidth={drivenPathEnabled ? RACELINE_LINE_WIDTH / 2 : undefined}
                  />
                  <SeamLines
                    centerlinePoints={centerline}
                    halfWidth={halfWidth}
                    splitBoundaries={ctx.splitBoundaries}
                    color="#666666"
                    coneBoundaries={coneBoundaries}
                  />
                  <SegmentShading
                    centerlinePoints={centerline}
                    halfWidth={halfWidth}
                    segments={segments}
                    hoveredSegmentIndex={null}
                    selectedSegmentIndex={null}
                    activeSegmentIndex={segments.length <= 1 ? null : activeSegmentIndex}
                    coneBoundaries={coneBoundaries}
                  />
                  {/* Read-only cross-section probe: reports hovered segment without
                      drawing any split/merge UI. Drives the viewer param panel on hover. */}
                  <EditorCrossSection
                    centerlinePoints={centerline}
                    halfWidth={halfWidth}
                    segments={segments}
                    splitBoundaries={ctx.splitBoundaries}
                    onHoveredSegment={handleHoveredSegmentChange}
                    onSplitValidityChange={handleSplitValidityChange}
                    currentSRef={currentSRef}
                    closestBoundaryIndexRef={closestBoundaryIndexRef}
                    onHiddenSeamChange={handleHiddenSeamChange}
                    readOnly
                    dragRef={dragRef}
                  />
                  {/* Start/finish line checkerboard — viewer only. */}
                  {startFinishCheckerboard &&
                    startFinishCheckerboard.squares.map((sq, i) => (
                      <mesh
                        key={i}
                        position={sq.pos}
                        rotation={[0, startFinishCheckerboard.angleY, 0]}
                        renderOrder={CHECKER_SQUARE_RENDER_ORDER}
                      >
                        <boxGeometry
                          args={[
                            CHECKER_SQUARE_SIZE,
                            CHECKER_SQUARE_THICKNESS,
                            CHECKER_SQUARE_SIZE,
                          ]}
                        />
                        <meshBasicMaterial color={sq.color} depthWrite={false} toneMapped={false} />
                      </mesh>
                    ))}
                </>
              )}
            </>
          )}

          {/* Editor mode: track centerline + borders + cross-section + seams + shading */}
          {fixedMode === 'editor' && centerline.length >= 2 && (
            <>
              <TrackLines
                centerlinePoints={centerline}
                racelinePoints={ctx.visibleRaceline}
                halfWidth={halfWidth}
                coneBoundaries={coneBoundaries}
                hideRaceline={isEditRaceline}
              />
              <EditorCrossSection
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                splitBoundaries={ctx.splitBoundaries}
                onHoveredSegment={handleHoveredSegmentChange}
                onSplitValidityChange={handleSplitValidityChange}
                currentSRef={currentSRef}
                closestBoundaryIndexRef={closestBoundaryIndexRef}
                onHiddenSeamChange={handleHiddenSeamChange}
                readOnly={isSelectEdit || mergeAnimation !== null || isEditRaceline}
                deleteMode={isDeleteMode}
                onMoveBoundary={handleMoveBoundary}
                dragRef={dragRef}
              />
              <SeamLines
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                splitBoundaries={ctx.splitBoundaries}
                hiddenBoundaryS={hiddenSeamS}
                coneBoundaries={coneBoundaries}
              />
              <SegmentShading
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                hoveredSegmentIndex={null}
                selectedSegmentIndex={!isSelectEdit ? null : ctx.selectedSegmentIndex}
                activeSegmentIndex={null}
                coneBoundaries={coneBoundaries}
              />
              <SegmentLabels
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                segmentNames={ctx.segmentNames}
              />
              {/* Raceline editing overlay */}
              {isEditRaceline && (
                <EditableRacelineOverlay
                  raceline={ctx.raceline}
                  sectorStartIndex={sectorStartIndex}
                  sectorEndIndex={sectorEndIndex}
                  isDragging={racelineDragActive}
                  onPointerDown={handleRacelinePointerDown}
                  onPointerMove={handleRacelinePointerMove}
                  onPointerUp={endRacelineDrag}
                />
              )}
              {mergeAnimation && (
                <Html position={mergeAnimation.position} center className="merge-overlay-html">
                  <span className="merge-overlay">&#x2715;</span>
                </Html>
              )}
              {/* Red X flash for invalid raceline drag */}
              {showInvalidX && invalidXPosition && (
                <Html position={invalidXPosition} center className="track-raceline-invalid-x-html">
                  <span className="track-raceline-invalid-x">{'✕'}</span>
                </Html>
              )}
            </>
          )}

          <CameraController
            ref={cameraRef}
            carRenderPoseRef={carRenderPoseRef}
            active={fixedMode === 'viewer'}
            forceMode={fixedMode === 'viewer' ? undefined : 'free'}
            orbitDisabled={
              fixedMode === 'editor' &&
              (effectiveHoveredIndex !== null || dragActive || racelineDragActive)
            }
            onModeChange={handleCameraModeChange}
            centerline={centerline}
            halfWidth={halfWidth}
          />
        </Suspense>
      </Canvas>

      {fixedMode === 'viewer' && <TelemetryHUD telemetry={telemetry} />}
      {fixedMode === 'viewer' && (
        <ViewerParamPanel
          segmentName={ctx.segmentNames[activeSegmentIndex ?? 0] ?? null}
          segmented={segments.length > 1}
          overrides={ctx.segmentOverrides[ctx.segmentNames[activeSegmentIndex ?? 0]]}
        />
      )}
      {fixedMode === 'editor' && isSelectEdit && selectedSegmentIndex !== null && (
        <SegmentParamPanel
          segmentName={ctx.segmentNames[selectedSegmentIndex] ?? `segment_${selectedSegmentIndex}`}
          overrides={ctx.segmentOverrides[ctx.segmentNames[selectedSegmentIndex]]}
          onOverrideChange={handleSegmentOverrideChange}
        />
      )}
      {fixedMode === 'editor' && isSelectEdit && (
        <SegmentListPanel
          segmentNames={ctx.segmentNames}
          hoveredSegmentIndex={effectiveHoveredIndex}
          selectedSegmentIndex={ctx.selectedSegmentIndex}
          editingSegmentIndex={editingSegmentIndex}
          onHoverEntry={handleListHover}
          onSelectSegment={handleListSelect}
          onRenameSegment={(index, name) => {
            setHistory((prev) => pushHistory(prev, currentSnapshot()))
            ctx.handleRenameSegment(index, name)
          }}
          onStopEditing={handleStopEditing}
        />
      )}
      {/* Control column: camera menu and driven-path toggle (viewer),
          editor tools and Apply (editor), re-center at bottom. */}
      <Box sx={hudControlColumnSx}>
        {fixedMode === 'viewer' && (
          <>
            <CameraViewMenu cameraRef={cameraRef} activeMode={cameraMode} disabled={false} />
            <Tooltip
              title={
                drivenPathEnabled
                  ? t('threeDVisualization.drivenPathHide')
                  : t('threeDVisualization.drivenPathShow')
              }
              placement="left"
            >
              <IconButton
                onClick={() => setDrivenPathEnabled((prev) => !prev)}
                size="small"
                sx={{
                  ...hudIconButtonSx,
                  ...(drivenPathEnabled && { color: 'primary.main' }),
                }}
              >
                <ThreeSixtyIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('threeDVisualization.recenterCamera')} placement="left">
              <IconButton onClick={handleReCenter} size="small" sx={hudIconButtonSx}>
                <CenterFocusStrongIcon />
              </IconButton>
            </Tooltip>
          </>
        )}
        {fixedMode === 'editor' && (
          <EditorHudControls
            editorMode={editorMode}
            isSelectEdit={isSelectEdit}
            isDeleteMode={isDeleteMode}
            isEditRaceline={isEditRaceline}
            foldOpen={foldOpen}
            foldHover={foldHover}
            undoDisabled={
              isEditRaceline ? racelineHistory.past.length === 0 : history.past.length === 0
            }
            redoDisabled={
              isEditRaceline ? racelineHistory.future.length === 0 : history.future.length === 0
            }
            optimizerMenuAvailable={optimizerMenuAvailable}
            optimizerDisabledReason={optimizerDisabledReason}
            optimizerBusy={ctx.optimizerBusy}
            segmentOverridesDirty={ctx.segmentOverridesDirty}
            segmentOverridesSaving={ctx.segmentOverridesSaving}
            applyDisabled={
              (!ctx.segmentOverridesDirty && !ctx.racelineDirtyRef.current) ||
              ctx.segmentOverridesSaving
            }
            onUndo={handleUndo}
            onRedo={handleRedo}
            onApply={handleApply}
            setEditorMode={handleChangeEditorMode}
            setFoldOpen={setFoldOpen}
            setFoldHover={setFoldHover}
            setOptimizerMenuAnchor={setOptimizerMenuAnchor}
            setResetMenuAnchor={setResetMenuAnchor}
            onReCenter={handleReCenter}
          />
        )}
      </Box>
      {fixedMode === 'editor' && (
        <Menu
          anchorEl={optimizerMenuAnchor}
          open={Boolean(optimizerMenuAnchor)}
          onClose={() => setOptimizerMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem
            disabled={!ctx.optimizerStatusRef.current?.supportedObjectives.includes('mincurv')}
            onClick={() => {
              setHistory((prev) => pushHistory(prev, currentSnapshot()))
              void ctx.optimizeRaceline('mincurv')
            }}
          >
            {t('threeDVisualization.racelineOptimizeMinCurv')}
          </MenuItem>
          <MenuItem
            disabled={!ctx.optimizerStatusRef.current?.supportedObjectives.includes('mintime')}
            onClick={() => {
              setHistory((prev) => pushHistory(prev, currentSnapshot()))
              void ctx.optimizeRaceline('mintime')
            }}
          >
            {t('threeDVisualization.racelineOptimizeMinTime')}
          </MenuItem>
          <MenuItem
            disabled={!racelineResetAvailable}
            onClick={() => {
              setHistory((prev) => pushHistory(prev, currentSnapshot()))
              void ctx.resetRacelineToCenterline()
            }}
          >
            {t('threeDVisualization.racelineResetToCenterline')}
          </MenuItem>
        </Menu>
      )}
      {fixedMode === 'editor' && (
        <Menu
          anchorEl={resetMenuAnchor}
          open={Boolean(resetMenuAnchor)}
          onClose={() => setResetMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <MenuItem
            onClick={() => {
              setResetMenuAnchor(null)
              setHistory((prev) => pushHistory(prev, currentSnapshot()))
              void ctx.resetRacelineToCenterline()
            }}
          >
            {t('threeDVisualization.resetSegments')}
          </MenuItem>
        </Menu>
      )}
      <Toast
        open={ctx.segmentSaveError !== null}
        severity="error"
        message={ctx.segmentSaveError ?? ''}
        onClose={() => ctx.clearSegmentSaveError()}
      />
      <Toast
        open={applySuccess}
        severity="success"
        message={t('threeDVisualization.segmentEditsApplied')}
        onClose={() => setApplySuccess(false)}
      />
      <Toast
        open={ctx.optimizerToast !== null}
        severity={ctx.optimizerToast?.severity ?? 'info'}
        message={ctx.optimizerToast?.message ?? ''}
        onClose={() => ctx.setOptimizerToast(null)}
      />
      <LapTimer laps={laps} dooCounter={dooCounter} simTimeSecRef={simTimeSecRef} />
    </Box>
  )
}

function computeCenterlineLength(centerline: Vec3[]): number {
  if (centerline.length < 2) return 0

  let length = 0
  for (let i = 1; i < centerline.length; i++) {
    const prev = centerline[i - 1]
    const current = centerline[i]
    length += Math.hypot(current.x - prev.x, current.y - prev.y, current.z - prev.z)
  }

  const first = centerline[0]
  const last = centerline[centerline.length - 1]
  const closingLength = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z)
  if (closingLength > CENTERLINE_CLOSING_DISTANCE_EPSILON) {
    length += closingLength
  }

  return length
}

/** Exposes invalidate() via ref for parent-triggered renders. Must be inside Canvas. */
function InvalidateBridge({
  invalidateRef,
}: {
  invalidateRef: MutableRefObject<(() => void) | null>
}) {
  const { invalidate } = useThree()
  useLayoutEffect(() => {
    invalidateRef.current = invalidate
    return () => {
      invalidateRef.current = null
    }
  }, [invalidate, invalidateRef])
  return null
}
