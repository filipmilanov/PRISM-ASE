import { useRef, useState, useMemo, useCallback, useEffect, useLayoutEffect, Suspense } from 'react'
import type { MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import CircularProgress from '@mui/material/CircularProgress'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import AltRouteIcon from '@mui/icons-material/AltRoute'
import ContentCutIcon from '@mui/icons-material/ContentCut'
import TuneIcon from '@mui/icons-material/Tune'
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined'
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
import { LoadingSpinner } from './LoadingSpinner'
import { CameraController, type CameraControllerHandle, type CameraMode } from './CameraController'
import { CameraViewMenu } from './CameraViewMenu'
import { ModeToggleHUD } from './ModeToggleHUD'
import { TrackLines } from './TrackLines'
import { EditorCrossSection } from './EditorCrossSection'
import { SeamLines } from './SeamLines'
import { SegmentShading } from './SegmentShading'
import { buildConeBoundaryModel, type ConeBoundaryModel } from './coneBorders'
import { SegmentLabels } from './SegmentLabels'
import { hudControlColumnSx, hudIconButtonSx } from './hudStyles'
import {
  loadEditorMode,
  saveEditorMode,
  loadDrivenPathEnabled,
  saveDrivenPathEnabled,
} from './editorStateStorage'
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
 * Cache for cone-derived boundary models, keyed by a stable fingerprint built
 * from cone startingPositions. Avoids rebuilding CatmullRom splines every
 * physics frame when only live `cone.position` values have changed.
 */
const boundaryModelCache = new Map<string, ConeBoundaryModel | null>()

interface ThreeDSceneProps {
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

  // Restore the viewer/editor mode (and sub-mode) once on mount, so leaving the
  // page while editing returns you to the editor.
  const [persistedMode] = useState(loadEditorMode)

  const [mode, setMode] = useState<'viewer' | 'editor'>(() => persistedMode?.mode ?? 'viewer')
  const [editorSubMode, setEditorSubMode] = useState<'split-merge' | 'select-edit'>(
    () => persistedMode?.editorSubMode ?? 'split-merge',
  )
  const [drivenPathEnabled, setDrivenPathEnabled] = useState(() => loadDrivenPathEnabled())
  const drivenPathBufferRef = useRef<DrivenPathBuffer>(createDrivenPathBuffer())

  // Stop the render loop while the tab is hidden. With frameloop="demand", new
  // frames are only produced when invalidate() is called (by InvalidateBridge
  // when Zenoh data arrives, or by useFrame callbacks during animations).
  const [docHidden, setDocHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  )
  useEffect(() => {
    const onVisibility = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  const { setMode: setTrackDataMode, refreshOptimizerStatus } = ctx

  // Always-current snapshots for the unmount/pagehide save (avoid stale closures).
  const modeStateRef = useRef(mode)
  const editorSubModeRef = useRef(editorSubMode)
  useEffect(() => {
    modeStateRef.current = mode
    editorSubModeRef.current = editorSubMode
  })

  useEffect(() => {
    const save = () =>
      saveEditorMode({ mode: modeStateRef.current, editorSubMode: editorSubModeRef.current })
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('pagehide', save)
      // Component unmount (e.g. switching panels): persist the current mode.
      save()
    }
  }, [])
  useEffect(() => {
    setTrackDataMode(mode)
  }, [mode, setTrackDataMode])

  // Persist driven-path toggle across panel switches / page reloads.
  useEffect(() => {
    saveDrivenPathEnabled(drivenPathEnabled)
  }, [drivenPathEnabled])

  useEffect(() => {
    if (mode === 'editor') {
      void refreshOptimizerStatus()
    }
  }, [mode, refreshOptimizerStatus])

  const [hoveredSegmentIndex, setHoveredSegmentIndex] = useState<number | null>(null)
  const [listHoveredSegmentIndex, setListHoveredSegmentIndex] = useState<number | null>(null)
  const [hiddenSeamS, setHiddenSeamS] = useState<number | null>(null)
  const [editingSegmentIndex, setEditingSegmentIndex] = useState<number | null>(null)
  const [optimizerMenuAnchor, setOptimizerMenuAnchor] = useState<HTMLElement | null>(null)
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
      ctx.handleOverrideChange(ctx.segmentNames[selectedSegmentIndex], paramName, override)
    },
    [ctx, selectedSegmentIndex],
  )

  const isViewer = mode === 'viewer'
  const isSplitMerge = editorSubMode === 'split-merge'
  // Reset-to-centerline only needs a live connection (optimizerStatus is non-null
  // once connected), not a healthy optimizer backend.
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

  // Cone-derived boundary model. The `cones` array identity churns every physics
  // frame, so we compute a cheap fingerprint from the static `startingPosition`
  // fields and cache the expensive spline build behind it (same pattern as the
  // module-level halfWidthCache above).
  const coneBoundaries = useMemo<ConeBoundaryModel | null>(() => {
    if (centerline.length < 2 || cones.length < 3) {
      boundaryModelCache.clear()
      return null
    }
    // Build a stable key from cone startingPositions (these never change frame-
    // to-frame; only `position` jitters). The key is cheap to compute so running
    // the useMemo body every render is fine — the expensive spline work is guarded
    // by the cache hit below.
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
      ctx.markDirty()
      ctx.setSelectedSegmentIndex(null)
      ctx.setSplitBoundaries((prev) => addSplitBoundary(prev, s, totalLength))
    },
    [ctx, totalLength],
  )

  const handleRemoveBoundary = useCallback(
    (boundaryIndex: number) => {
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
    [centerline, ctx],
  )

  const handleHoveredSegmentChange = useCallback((index: number | null) => {
    hoveredSegmentIndexRef.current = index
    setHoveredSegmentIndex(index)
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

  const wasDraggingAtDownRef = useRef(false)

  const handleModeToggle = useCallback(async () => {
    await ctx.onBeforeModeToggle()
    setMode((prev) => (prev === 'viewer' ? 'editor' : 'viewer'))
  }, [ctx])

  const handleEditorModeToggle = useCallback(() => {
    setEditorSubMode((prev) => (prev === 'split-merge' ? 'select-edit' : 'split-merge'))
  }, [])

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
        // If OrbitControls started a drag since before this mousedown,
        // this is an orbit release: never split or remove.
        const dragged = (cameraRef.current?.wasDragging ?? false) !== wasDraggingAtDownRef.current
        cameraRef.current?.clearDrag()
        if (dragged) return
        if ((e.target as HTMLElement)?.tagName !== 'CANVAS') return

        if (!isViewer) {
          if (isSplitMerge) {
            if (e.button === 0 && !mergeAnimActiveRef.current) {
              const s = currentSRef.current
              const segIdx = hoveredSegmentIndexRef.current
              if (s !== null && segIdx !== null) {
                if (isCurrentSplitValidRef.current) {
                  handleSplit(s)
                } else {
                  const boundaryIndex = closestBoundaryIndexRef.current
                  if (boundaryIndex !== null) {
                    handleRemoveBoundary(boundaryIndex)
                  }
                }
              }
            }
          } else {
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
          {isViewer && (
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
          {!isViewer && centerline.length >= 2 && (
            <>
              <TrackLines
                centerlinePoints={centerline}
                racelinePoints={ctx.visibleRaceline}
                halfWidth={halfWidth}
                coneBoundaries={coneBoundaries}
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
                readOnly={editorSubMode === 'select-edit' || mergeAnimation !== null}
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
                selectedSegmentIndex={isSplitMerge ? null : ctx.selectedSegmentIndex}
                activeSegmentIndex={null}
                coneBoundaries={coneBoundaries}
              />
              <SegmentLabels
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                segmentNames={ctx.segmentNames}
              />
              {mergeAnimation && (
                <Html position={mergeAnimation.position} center className="merge-overlay-html">
                  <span className="merge-overlay">&#x2715;</span>
                </Html>
              )}
            </>
          )}

          <CameraController
            ref={cameraRef}
            carRenderPoseRef={carRenderPoseRef}
            active={isViewer}
            forceMode={isViewer ? undefined : 'free'}
            orbitDisabled={!isViewer && effectiveHoveredIndex !== null}
            onModeChange={handleCameraModeChange}
            centerline={centerline}
            halfWidth={halfWidth}
          />
        </Suspense>
      </Canvas>

      <ModeToggleHUD
        mode={mode}
        onToggle={() => {
          void handleModeToggle()
        }}
        disabled={ctx.segmentOverridesSaving}
      />
      {isViewer && <TelemetryHUD telemetry={telemetry} />}
      {isViewer && (
        <ViewerParamPanel
          segmentName={ctx.segmentNames[activeSegmentIndex ?? 0] ?? null}
          segmented={segments.length > 1}
          overrides={ctx.segmentOverrides[ctx.segmentNames[activeSegmentIndex ?? 0]]}
        />
      )}
      {!isViewer && !isSplitMerge && selectedSegmentIndex !== null && (
        <SegmentParamPanel
          segmentName={ctx.segmentNames[selectedSegmentIndex] ?? `segment_${selectedSegmentIndex}`}
          overrides={ctx.segmentOverrides[ctx.segmentNames[selectedSegmentIndex]]}
          onOverrideChange={handleSegmentOverrideChange}
        />
      )}
      {!isViewer && !isSplitMerge && (
        <SegmentListPanel
          segmentNames={ctx.segmentNames}
          hoveredSegmentIndex={effectiveHoveredIndex}
          selectedSegmentIndex={ctx.selectedSegmentIndex}
          editingSegmentIndex={editingSegmentIndex}
          onHoverEntry={handleListHover}
          onSelectSegment={handleListSelect}
          onRenameSegment={ctx.handleRenameSegment}
          onStopEditing={handleStopEditing}
        />
      )}
      {/* Right-rail control column: camera-view menu (both modes), then editor tools
          in the editor, then re-center at the bottom. */}
      <Box sx={hudControlColumnSx}>
        <CameraViewMenu cameraRef={cameraRef} activeMode={cameraMode} disabled={!isViewer} />
        {isViewer && (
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
              <RouteOutlinedIcon />
            </IconButton>
          </Tooltip>
        )}
        {!isViewer && (
          <>
            <Tooltip title={editorModeLabel} placement="left">
              <IconButton onClick={handleEditorModeToggle} size="small" sx={hudIconButtonSx}>
                {isSplitMerge ? <ContentCutIcon /> : <TuneIcon />}
              </IconButton>
            </Tooltip>
            <Tooltip
              title={
                optimizerMenuAvailable
                  ? t('threeDVisualization.racelineOptimizer')
                  : optimizerDisabledReason
              }
              placement="left"
            >
              <span style={{ display: 'inline-flex' }}>
                <IconButton
                  onClick={(event) => setOptimizerMenuAnchor(event.currentTarget)}
                  size="small"
                  disabled={!optimizerMenuAvailable}
                  sx={hudIconButtonSx}
                >
                  {ctx.optimizerBusy ? <CircularProgress size={20} /> : <AltRouteIcon />}
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
        {recenterButton}
      </Box>
      {!isViewer && (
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
              void ctx.optimizeRaceline('mincurv')
            }}
          >
            {t('threeDVisualization.racelineOptimizeMinCurv')}
          </MenuItem>
          <MenuItem
            disabled={!ctx.optimizerStatusRef.current?.supportedObjectives.includes('mintime')}
            onClick={() => {
              void ctx.optimizeRaceline('mintime')
            }}
          >
            {t('threeDVisualization.racelineOptimizeMinTime')}
          </MenuItem>
          <MenuItem
            disabled={!racelineResetAvailable}
            onClick={() => {
              void ctx.resetRacelineToCenterline()
            }}
          >
            {t('threeDVisualization.racelineResetToCenterline')}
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

/** Writes R3F's invalidate() into a ref so the parent can trigger renders when
 *  Zenoh data arrives (frameloop="demand" bootstrap). Must be a child of Canvas. */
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
