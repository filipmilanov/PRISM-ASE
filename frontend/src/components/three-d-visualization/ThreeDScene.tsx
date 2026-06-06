import { useRef, useState, useMemo, useCallback, useEffect, Suspense } from 'react'
import type { MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong'
import { ContactShadows, Html } from '@react-three/drei'
import { Toast } from '../alert/Toast'
import { enuPositionToThree } from './coords'
import { useSegmentState } from '../../context/SegmentStateContext'
import Box from '@mui/material/Box'
import { InfiniteGrid } from './InfiniteGrid'
import { CarModel } from './CarModel'
import { ConeModels, type ConeDatum } from './ConeModels'
import { LoadingSpinner } from './LoadingSpinner'
import { CameraController, type CameraControllerHandle } from './CameraController'
import { CameraToggleHUD } from './CameraToggleHUD'
import { ModeToggleHUD } from './ModeToggleHUD'
import { EditorModeToggleHUD } from './EditorModeToggleHUD'
import { TrackLines } from './TrackLines'
import { EditorCrossSection } from './EditorCrossSection'
import { SeamLines } from './SeamLines'
import { SegmentShading } from './SegmentShading'
import { SegmentLabels } from './SegmentLabels'
import { SegmentListPanel } from './SegmentListPanel'
import { SegmentParamPanel, type SegmentParamOverride } from './SegmentParamPanel'
import { ViewerParamPanel } from './ViewerParamPanel'
import { useZenohSession } from '../../context/useZenohSession'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import {
  fetchSegmentOverridesJson,
  parseSegmentOverridesJson,
  serializeSegmentOverrides,
  setSegmentOverridesJson,
  subscribeSegmentOverrideEvents,
} from '../../lib/segmentOverrideService'
import {
  computeCumulativeLengths,
  createClosedLoopPoints,
  estimateTrackHalfWidth,
  getPointAndDirectionAtS,
} from './trackBorders'
import {
  addSplitBoundary,
  deriveSegments,
  findSegmentContaining,
  formatSegmentName,
  removeSingleBoundary,
} from './trackSegments'
import type { Pose3D, Vec3 } from '../../zenoh/types'
import {
  CENTERLINE_CLOSING_DISTANCE_EPSILON,
  MERGE_ANIMATION_DURATION_MS,
  SCENE_BG,
} from '../../constants'
import './styles.css'

const halfWidthCache = new WeakMap<Vec3[], number>()

interface ThreeDSceneProps {
  carPoseRef: MutableRefObject<Pose3D | null>
  cones: ConeDatum[]
  centerline: Vec3[]
  laps: number
  trackFingerprint: string | null
}

export function ThreeDScene({
  carPoseRef,
  cones,
  centerline,
  laps,
  trackFingerprint,
}: ThreeDSceneProps) {
  const { t } = useTranslation()
  const { session, contract, status } = useZenohSession()
  const parameterKeyExprs = useMemo(() => {
    const all = contractKeyExprs(contract)
    if (!all) return null
    return {
      getParameters: all.getParameters,
      setParameters: all.setParameters,
      parameterEvents: all.parameterEvents,
    }
  }, [contract])
  const cameraRef = useRef<CameraControllerHandle>(null)
  const currentSRef = useRef<number | null>(null)
  const hoveredSegmentIndexRef = useRef<number | null>(null)
  const isCurrentSplitValidRef = useRef(false)
  const closestBoundaryIndexRef = useRef<number | null>(null)
  const [mode, setMode] = useState<'viewer' | 'editor'>('viewer')
  const [editorSubMode, setEditorSubMode] = useState<'split-merge' | 'select-edit'>('split-merge')
  const {
    splitBoundaries,
    setSplitBoundaries,
    nameMapRef,
    nameCounterRef,
    nameVersion,
    bumpNameVersion,
    segmentOverrides,
    setSegmentOverrides,
    selectedSegmentIndex,
    setSelectedSegmentIndex,
  } = useSegmentState()

  const [hoveredSegmentIndex, setHoveredSegmentIndex] = useState<number | null>(null)
  const [listHoveredSegmentIndex, setListHoveredSegmentIndex] = useState<number | null>(null)
  const [hiddenSeamS, setHiddenSeamS] = useState<number | null>(null)
  const [editingSegmentIndex, setEditingSegmentIndex] = useState<number | null>(null)
  const [, setSegmentOverridesHydrated] = useState(false)
  const [segmentOverridesDirty, setSegmentOverridesDirty] = useState(false)
  const [segmentOverridesSaving, setSegmentOverridesSaving] = useState(false)
  const [segmentSaveError, setSegmentSaveError] = useState<string | null>(null)
  const [segmentNames, setSegmentNames] = useState<string[]>([])
  const [mergeAnimation, setMergeAnimation] = useState<{
    position: THREE.Vector3
    id: number
  } | null>(null)
  const mergeAnimIdRef = useRef(0)
  const mergeAnimActiveRef = useRef(false)
  const lastSentSegmentOverridesJsonRef = useRef<string | null>(null)
  const lastAppliedSegmentOverridesJsonRef = useRef<string | null>(null)
  const lastSyncedTrackFingerprintRef = useRef<string | null | undefined>(undefined)
  const pendingExternalSegmentResyncRef = useRef(false)
  const segmentOverrideFlushInFlightRef = useRef(false)
  const segmentOverrideFetchGenerationRef = useRef(0)
  const segmentOverrideLocalWriteGenerationRef = useRef(0)
  const modeRef = useRef(mode)
  modeRef.current = mode

  const segments = useMemo(() => deriveSegments(splitBoundaries), [splitBoundaries])

  const lapProgress = laps >= 0 ? laps - Math.floor(laps) : -1

  const activeSegmentIndex = useMemo(() => {
    if (lapProgress < 0 || segments.length === 0) return null
    const found = findSegmentContaining(segments, lapProgress)
    return found?.index ?? null
  }, [lapProgress, segments])

  // Derive segment names from a stable map keyed by segment s0 (start boundary).
  // When a segment is split, the half with the original s0 keeps its name;
  // the new half gets a fresh auto-generated name.
  // When segments are merged, the surviving segment keeps whichever name was
  // mapped to its s0.
  useEffect(() => {
    const map = nameMapRef.current
    const names = segments.map((seg) => {
      const key = seg.s0.toFixed(9)
      let name = map.get(key)
      if (!name) {
        name = formatSegmentName(++nameCounterRef.current)
        map.set(key, name)
      }
      return name
    })
    setSegmentNames(names)
  }, [segments, nameVersion, nameMapRef, nameCounterRef])

  const hydrateSegmentOverrides = useCallback(
    (json: string) => {
      setSegmentOverridesDirty(false)

      const parsed = parseSegmentOverridesJson(json)

      if (parsed.segments.length >= 2) {
        setSplitBoundaries(parsed.segments.map((segment) => segment.s0).sort((a, b) => a - b))
      } else {
        setSplitBoundaries([])
      }
      setSelectedSegmentIndex(null)

      const nextNameMap = new Map<string, string>()
      let maxCounter = nameCounterRef.current
      for (const segment of parsed.segments) {
        nextNameMap.set(segment.s0.toFixed(9), segment.name)
        const match = /^segment_(\d+)$/.exec(segment.name)
        if (match) {
          maxCounter = Math.max(maxCounter, Number(match[1]))
        }
      }
      if (parsed.segments.length > 0) {
        nameMapRef.current = nextNameMap
        nameCounterRef.current = maxCounter
        bumpNameVersion()
      } else {
        nameMapRef.current = new Map()
        nameCounterRef.current = 0
        bumpNameVersion()
      }

      setSegmentOverrides(parsed.overrides)
      lastAppliedSegmentOverridesJsonRef.current = json
    },
    [
      bumpNameVersion,
      nameCounterRef,
      nameMapRef,
      setSegmentOverrides,
      setSelectedSegmentIndex,
      setSplitBoundaries,
    ],
  )

  useEffect(() => {
    if (!session || status !== 'connected' || !parameterKeyExprs) {
      queueMicrotask(() => {
        setSegmentOverridesHydrated(false)
        setSegmentOverridesDirty(false)
      })
      return
    }

    const trackChanged = lastSyncedTrackFingerprintRef.current !== trackFingerprint

    if (segmentOverrideFlushInFlightRef.current) {
      return
    }

    if (mode === 'editor') {
      if (trackChanged || pendingExternalSegmentResyncRef.current) {
        pendingExternalSegmentResyncRef.current = true
      }
      return
    }

    const shouldResync = pendingExternalSegmentResyncRef.current || trackChanged
    if (!shouldResync) {
      return
    }

    let cancelled = false
    const fetchGeneration = ++segmentOverrideFetchGenerationRef.current
    const localWriteGeneration = segmentOverrideLocalWriteGenerationRef.current
    queueMicrotask(() => {
      if (!cancelled) setSegmentOverridesHydrated(false)
    })
    fetchSegmentOverridesJson(session, parameterKeyExprs.getParameters)
      .then((json) => {
        if (
          cancelled ||
          segmentOverrideFlushInFlightRef.current ||
          fetchGeneration !== segmentOverrideFetchGenerationRef.current ||
          localWriteGeneration !== segmentOverrideLocalWriteGenerationRef.current
        )
          return
        hydrateSegmentOverrides(json)
        setSegmentOverridesHydrated(true)
        lastSyncedTrackFingerprintRef.current = trackFingerprint
        pendingExternalSegmentResyncRef.current = false
      })
      .catch(() => {
        if (!cancelled) setSegmentOverridesHydrated(true)
      })

    return () => {
      cancelled = true
    }
  }, [session, status, parameterKeyExprs, trackFingerprint, mode, hydrateSegmentOverrides])

  const getCurrentSegmentOverrideJson = useCallback(() => {
    const map = nameMapRef.current
    const names = segments.map((segment) => {
      const key = segment.s0.toFixed(9)
      let name = map.get(key)
      if (!name) {
        name = formatSegmentName(++nameCounterRef.current)
        map.set(key, name)
      }
      return name
    })

    return serializeSegmentOverrides(segments, names, segmentOverrides)
  }, [nameCounterRef, nameMapRef, segments, segmentOverrides])

  const flushSegmentOverrides = useCallback(async (): Promise<{
    success: boolean
    reason?: string
  }> => {
    pendingExternalSegmentResyncRef.current = false
    lastSyncedTrackFingerprintRef.current = trackFingerprint

    if (!session || status !== 'connected' || !parameterKeyExprs) {
      return { success: false, reason: t('threeDVisualization.segmentSaveUnavailable') }
    }

    const json = getCurrentSegmentOverrideJson()
    if (json === lastAppliedSegmentOverridesJsonRef.current) {
      setSegmentOverridesDirty(false)
      return { success: true }
    }

    segmentOverrideFlushInFlightRef.current = true
    segmentOverrideLocalWriteGenerationRef.current += 1
    lastSentSegmentOverridesJsonRef.current = json
    try {
      const result = await setSegmentOverridesJson(session, parameterKeyExprs.setParameters, json)
      if (result.successful) {
        lastAppliedSegmentOverridesJsonRef.current = json
        setSegmentOverridesDirty(false)
        return { success: true }
      }
      if (lastSentSegmentOverridesJsonRef.current === json) {
        lastSentSegmentOverridesJsonRef.current = null
      }
      return { success: false, reason: result.reason || t('threeDVisualization.segmentSaveFailed') }
    } catch {
      if (lastSentSegmentOverridesJsonRef.current === json) {
        lastSentSegmentOverridesJsonRef.current = null
      }
      return { success: false, reason: t('threeDVisualization.segmentSaveFailed') }
    } finally {
      segmentOverrideFlushInFlightRef.current = false
    }
  }, [getCurrentSegmentOverrideJson, parameterKeyExprs, session, status, t, trackFingerprint])

  const handleModeToggle = useCallback(async () => {
    if (segmentOverridesSaving) return

    if (mode === 'editor') {
      if (segmentOverridesDirty) {
        setSegmentOverridesSaving(true)
        setSegmentSaveError(null)
        const result = await flushSegmentOverrides()
        setSegmentOverridesSaving(false)
        if (!result.success) {
          setSegmentSaveError(result.reason ?? t('threeDVisualization.segmentSaveFailed'))
          return
        }
      }
      setMode('viewer')
      return
    }

    setEditingSegmentIndex(null)
    hoveredSegmentIndexRef.current = null
    isCurrentSplitValidRef.current = false
    closestBoundaryIndexRef.current = null
    setHoveredSegmentIndex(null)
    currentSRef.current = null
    setMode('editor')
  }, [flushSegmentOverrides, mode, segmentOverridesDirty, segmentOverridesSaving, t])

  useEffect(() => {
    if (!session || status !== 'connected' || !parameterKeyExprs) return

    let cancelled = false
    let unsubscribe: (() => void) | null = null
    subscribeSegmentOverrideEvents(session, parameterKeyExprs.parameterEvents, (json) => {
      if (lastSentSegmentOverridesJsonRef.current === json) {
        lastSentSegmentOverridesJsonRef.current = null
        lastAppliedSegmentOverridesJsonRef.current = json
        return
      }
      if (segmentOverrideFlushInFlightRef.current) {
        return
      }
      if (modeRef.current === 'editor') {
        pendingExternalSegmentResyncRef.current = true
        return
      }
      try {
        hydrateSegmentOverrides(json)
        pendingExternalSegmentResyncRef.current = false
      } catch {
        // Ignore invalid remote state; the stack validates accepted values.
      }
    })
      .then((fn) => {
        if (cancelled) {
          fn()
        } else {
          unsubscribe = fn
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [session, status, parameterKeyExprs, hydrateSegmentOverrides])

  // Half-width is a static track property. estimateTrackHalfWidth is
  // O(cones × centerline); compute once per centerline and freeze when
  // a usable estimate exists so cone jitter does not trigger recompute.
  const halfWidth = useMemo(() => {
    const cached = halfWidthCache.get(centerline)
    if (cached !== undefined) return cached
    const value = estimateTrackHalfWidth(centerline, cones)
    // Only freeze once enough cones are present for a non-fallback estimate;
    // the centerline can arrive before the (throttled) cones.
    if (centerline.length >= 2 && cones.length >= 3) {
      halfWidthCache.set(centerline, value)
    }
    return value
  }, [centerline, cones])

  const totalLength = useMemo(() => computeCenterlineLength(centerline), [centerline])

  const [isFreeCamera, setIsFreeCamera] = useState(true) // default is 'free'

  const handleCameraModeChange = useCallback((mode: 'free' | 'chase') => {
    setIsFreeCamera(mode === 'free')
  }, [])

  const handleReCenter = useCallback(() => {
    if (centerline.length >= 2 && cameraRef.current) {
      cameraRef.current.fitTrackInView(centerline, halfWidth)
    }
  }, [centerline, halfWidth])

  const handleSplit = useCallback(
    (s: number) => {
      setSegmentOverridesDirty(true)
      setSelectedSegmentIndex(null)
      setSplitBoundaries((prev) => addSplitBoundary(prev, s, totalLength))
    },
    [setSelectedSegmentIndex, setSplitBoundaries, totalLength],
  )

  const handleRemoveBoundary = useCallback(
    (boundaryIndex: number) => {
      setSegmentOverridesDirty(true)
      setSelectedSegmentIndex(null)
      setSplitBoundaries((prev) => {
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
            setTimeout(() => {
              mergeAnimActiveRef.current = false
              setMergeAnimation((cur) => (cur?.id === id ? null : cur))
            }, MERGE_ANIMATION_DURATION_MS)
          }
        }
        return removeSingleBoundary(prev, boundaryIndex)
      })
    },
    [centerline, setSelectedSegmentIndex, setSplitBoundaries],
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
      if (selectedSegmentIndex === index) return // already selected
      setSelectedSegmentIndex(index)
      setEditingSegmentIndex(null)
    },
    [selectedSegmentIndex, setSelectedSegmentIndex],
  )

  // List-only: first click selects, second click on the same entry edits.
  const handleListSelect = useCallback(
    (index: number) => {
      if (selectedSegmentIndex === index) {
        setEditingSegmentIndex(index)
      } else {
        setSelectedSegmentIndex(index)
        setEditingSegmentIndex(null)
      }
    },
    [selectedSegmentIndex, setSelectedSegmentIndex],
  )

  const handleRenameSegment = useCallback(
    (index: number, name: string) => {
      const seg = segments[index]
      if (!seg) return
      setSegmentOverridesDirty(true)
      nameMapRef.current.set(seg.s0.toFixed(9), name)
      bumpNameVersion()
    },
    [bumpNameVersion, nameMapRef, segments],
  )

  const handleStopEditing = useCallback(() => {
    setEditingSegmentIndex(null)
  }, [])

  const handleOverrideChange = useCallback(
    (segmentName: string, paramName: string, override: SegmentParamOverride) => {
      setSegmentOverridesDirty(true)
      setSegmentOverrides((prev) => ({
        ...prev,
        [segmentName]: {
          ...(prev[segmentName] || {}),
          [paramName]: override,
        },
      }))
    },
    [setSegmentOverrides],
  )

  const wasDraggingAtDownRef = useRef(false)

  const handleEditorModeToggle = useCallback(() => {
    setEditorSubMode((prev) => (prev === 'split-merge' ? 'select-edit' : 'split-merge'))
  }, [])

  const isViewer = mode === 'viewer'
  const isSplitMerge = editorSubMode === 'split-merge'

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
              } else if (selectedSegmentIndex !== null) {
                setSelectedSegmentIndex(null)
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
        gl={{
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        camera={{ position: [50, 30, 50], fov: 60, near: 0.1, far: 1000 }}
        style={{ background: SCENE_BG, display: 'block', height: '100%', width: '100%' }}
      >
        {/* Defer all rendering until GLB assets are loaded. */}
        <Suspense fallback={<LoadingSpinner />}>
          <fog attach="fog" args={[SCENE_BG, 90, 220]} />

          <hemisphereLight args={['#cdd6e6', '#4a4a52', 1.0]} />
          <directionalLight position={[60, 100, 40]} intensity={1.6} />
          <ambientLight intensity={0.35} />

          <group position={[0, -0.02, 0]}>
            <InfiniteGrid size1={1} size2={5} color="#9aa3b2" distance={200} />
          </group>

          <ContactShadows
            position={[0, 0, 0]}
            scale={200}
            far={20}
            blur={2.5}
            opacity={0.45}
            color="#000000"
            resolution={1024}
          />

          {/* Viewer mode: racecar + track cones + seam lines + active segment */}
          {isViewer && (
            <>
              <ConeModels cones={cones} />
              <CarModel carPoseRef={carPoseRef} />
              {centerline.length >= 2 && (
                <>
                  <SeamLines
                    centerlinePoints={centerline}
                    halfWidth={halfWidth}
                    splitBoundaries={splitBoundaries}
                    color="#666666"
                  />
                  <SegmentShading
                    centerlinePoints={centerline}
                    halfWidth={halfWidth}
                    segments={segments}
                    hoveredSegmentIndex={null}
                    selectedSegmentIndex={null}
                    activeSegmentIndex={segments.length <= 1 ? null : activeSegmentIndex}
                  />
                </>
              )}
            </>
          )}

          {/* Editor mode: track centerline + borders + cross-section + seams + shading */}
          {!isViewer && centerline.length >= 2 && (
            <>
              <TrackLines centerlinePoints={centerline} halfWidth={halfWidth} />
              <EditorCrossSection
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                splitBoundaries={splitBoundaries}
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
                splitBoundaries={splitBoundaries}
                hiddenBoundaryS={hiddenSeamS}
              />
              <SegmentShading
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                hoveredSegmentIndex={isSplitMerge ? null : effectiveHoveredIndex}
                selectedSegmentIndex={isSplitMerge ? null : selectedSegmentIndex}
                activeSegmentIndex={null}
              />
              <SegmentLabels
                centerlinePoints={centerline}
                halfWidth={halfWidth}
                segments={segments}
                segmentNames={segmentNames}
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
            carPoseRef={carPoseRef}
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
        disabled={segmentOverridesSaving}
      />
      {isViewer && activeSegmentIndex !== null && (
        <ViewerParamPanel
          segmentName={segmentNames[activeSegmentIndex]}
          overrides={segmentOverrides[segmentNames[activeSegmentIndex]]}
        />
      )}
      {!isViewer && !isSplitMerge && selectedSegmentIndex !== null && (
        <SegmentParamPanel
          segmentName={segmentNames[selectedSegmentIndex] ?? `segment_${selectedSegmentIndex}`}
          overrides={segmentOverrides[segmentNames[selectedSegmentIndex]]}
          onOverrideChange={(paramName, override) =>
            handleOverrideChange(segmentNames[selectedSegmentIndex], paramName, override)
          }
        />
      )}
      {!isViewer && !isSplitMerge && (
        <SegmentListPanel
          segmentNames={segmentNames}
          hoveredSegmentIndex={effectiveHoveredIndex}
          selectedSegmentIndex={selectedSegmentIndex}
          editingSegmentIndex={editingSegmentIndex}
          onHoverEntry={handleListHover}
          onSelectSegment={handleListSelect}
          onRenameSegment={handleRenameSegment}
          onStopEditing={handleStopEditing}
        />
      )}
      <CameraToggleHUD
        cameraRef={cameraRef}
        disabled={!isViewer}
        sxTop="var(--prism-camera-toggle-hud-top)"
      />
      {!isViewer && <EditorModeToggleHUD mode={editorSubMode} onToggle={handleEditorModeToggle} />}
      {isFreeCamera && (
        <Tooltip title={t('threeDVisualization.recenterCamera')} placement="left">
          <IconButton
            onClick={handleReCenter}
            size="small"
            sx={{
              position: 'absolute',
              top: 'var(--prism-recenter-camera-hud-top)',
              right: 'var(--prism-overlay-panel-gap)',
              zIndex: 'var(--prism-overlay-panel-z-index)',
              bgcolor: 'rgba(30, 30, 30, 0.75)',
              color: 'grey.400',
              '&:hover': {
                bgcolor: 'rgba(50, 50, 50, 0.85)',
                color: 'primary.main',
              },
              transition: 'color 0.2s, background-color 0.2s',
            }}
          >
            <CenterFocusStrongIcon />
          </IconButton>
        </Tooltip>
      )}
      <Toast
        open={segmentSaveError !== null}
        severity="error"
        message={segmentSaveError ?? ''}
        onClose={() => setSegmentSaveError(null)}
      />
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
