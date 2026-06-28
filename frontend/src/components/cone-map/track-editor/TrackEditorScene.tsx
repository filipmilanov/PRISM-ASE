import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import * as THREE from 'three'

import type { ConeColor, ConeData, TrackPoint } from '../types'
import { ConeMesh } from '../ConeMesh'
import { CONE_COLOR_ORANGE_BIG, CONE_FOOTPRINT_RADIUS } from '../ConeModels'
import {
  getBigOrangeConeSidesViolation,
  getOrangeConesDistanceViolation,
  pointSegmentDistanceSq,
  wouldOverlapCone,
} from '../trackValidation'
import type { TrackValidationFailure } from '../trackValidation'
import {
  CAMERA_FAR,
  CAMERA_NEAR,
  CAR_HALF_WIDTH_M,
  DEFAULT_CAMERA_FOV,
  DEFAULT_CAMERA_POSITION,
  GRID_DEFAULT_COLOR,
  SCENE_BG,
} from '../../../constants'
import { createCarRenderPose } from '../../three-d-visualization/carRenderPose'
import {
  CameraController,
  type CameraControllerHandle,
} from '../../three-d-visualization/CameraController'
import { InfiniteGrid } from '../../three-d-visualization/InfiniteGrid'
import {
  CHECKER_SQUARE_RENDER_ORDER,
  CHECKER_SQUARE_SIZE,
  CHECKER_SQUARE_THICKNESS,
  computeCheckerboardSquares,
} from '../../three-d-visualization/startFinishCheckerboard'
import { estimateTrackHalfWidth } from '../../three-d-visualization/trackBorders'
import type { ConeDatum } from '../../three-d-visualization/ConeModels'
import type { Vec3 } from '../../../zenoh/types'
import styles from './TrackEditorScene.module.css'

export type TrackEditorSceneHandle = {
  recenter: () => void
  startConePlacement: (color: ConeColor) => void
}

type TrackEditorSceneProps = {
  cones: ConeData[]
  track: TrackPoint[]
  showCones: boolean
  showTrack: boolean
  coneScale?: number
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => boolean
  onUpdateTrack: (track: TrackPoint[]) => void
  onInvalidDrag?: (reason: TrackValidationFailure) => void
  validateTrackDrag?: (track: TrackPoint[]) => TrackValidationFailure | null
  onCommitConeDrag?: (id: string, origX: number, origY: number) => void
  onCommitTrackDrag?: (prevTrack: TrackPoint[]) => void
  onAddCone?: (color: ConeColor, x: number, y: number) => void
}

const INVALID_COLOR = '#ff4444'
const CENTERLINE_COLOR = '#e6f2e6'
const CLICK_MULTIPLIER = 6
const CLICK_TARGET_LINE_WIDTH = 12
const VISIBLE_DOT_PX = 9
const CONE_CLICK_TARGET_PX = 24
const INVALID_X_DURATION_MS = 500
const TRACK_LINE_Y = 0.02
// Click-target Y offset above cone.
const CONE_CLICK_TARGET_Y = 0.18
// t²(1-t)² bump gain for sector bend weighting.
const SECTOR_BEND_WEIGHT_GAIN = 16

const _ndcA = new THREE.Vector3()
const _ndcB = new THREE.Vector3()

function ScreenSizeDot({
  position,
  diameterPx,
  color,
  opacity,
  renderOrder,
}: {
  position: [number, number, number]
  diameterPx: number
  color: string
  opacity: number
  renderOrder: number
}) {
  const ref = useRef<THREE.Mesh>(null!)
  const { camera, size } = useThree()

  useFrame(() => {
    if (size.height <= 0) return
    const cam = camera as THREE.PerspectiveCamera
    _ndcA.set(position[0], position[1], position[2]).project(cam)
    const ndcPerPixel = 2 / size.height
    _ndcB.copy(_ndcA).setComponent(1, _ndcA.y + diameterPx * ndcPerPixel)
    _ndcA.unproject(cam)
    _ndcB.unproject(cam)
    ref.current.scale.setScalar(_ndcA.distanceTo(_ndcB))
  })

  return (
    <mesh ref={ref} position={position} renderOrder={renderOrder}>
      <sphereGeometry args={[0.5, 24, 24]} />
      <meshStandardMaterial
        color={color}
        transparent
        opacity={opacity}
        depthTest={false}
        depthWrite={false}
      />
    </mesh>
  )
}

function getSectorPaths(
  start: number,
  end: number,
  length: number,
): { shorter: number[]; longer: number[] } | null {
  if (length <= 0) return null
  const forward: number[] = []
  for (let i = start; i !== end; i = (i + 1) % length) forward.push(i)
  forward.push(end)

  const backward: number[] = []
  for (let i = start; i !== end; i = (i - 1 + length) % length) backward.push(i)
  backward.push(end)

  return backward.length < forward.length
    ? { shorter: backward, longer: forward }
    : { shorter: forward, longer: backward }
}

function sampleTrackArc(
  indices: number[],
  track: TrackPoint[],
  resolution: number,
): THREE.Vector3[] {
  if (indices.length < 2) return []
  if (track.length < 3) {
    const controls = indices.map((i) => new THREE.Vector3(track[i].x, TRACK_LINE_Y, -track[i].y))
    const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal', 0.5)
    return curve.getPoints(Math.max(indices.length * resolution, 32))
  }

  const start = indices[0]
  const end = indices[indices.length - 1]
  const second = indices[1]
  const step = second === (start + 1) % track.length ? 1 : -1
  const guardBefore = (start - step + track.length) % track.length
  const guardAfter = (end + step + track.length) % track.length
  const guardedIndices = [guardBefore, ...indices, guardAfter]
  const controls = guardedIndices.map(
    (i) => new THREE.Vector3(track[i].x, TRACK_LINE_Y, -track[i].y),
  )
  const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal', 0.5)
  const divisions = Math.max(indices.length * resolution, 32)
  const firstSelectedT = 1 / (guardedIndices.length - 1)
  const lastSelectedT = (guardedIndices.length - 2) / (guardedIndices.length - 1)
  const points: THREE.Vector3[] = []

  for (let i = 0; i <= divisions; i += 1) {
    const t = firstSelectedT + (lastSelectedT - firstSelectedT) * (i / divisions)
    points.push(curve.getPoint(t))
  }

  return points
}

function ClickableLine({
  points,
  color,
  lineWidth,
  renderOrder,
  clickTargetProps,
}: {
  points: THREE.Vector3[]
  color: string
  lineWidth: number
  renderOrder: number
  clickTargetProps: Record<string, unknown>
}) {
  return (
    <>
      <Line
        points={points}
        lineWidth={CLICK_TARGET_LINE_WIDTH}
        transparent
        opacity={0}
        depthTest={false}
        depthWrite={false}
        renderOrder={renderOrder - 1}
        {...clickTargetProps}
      />
      <Line
        points={points}
        color={color}
        lineWidth={lineWidth}
        transparent
        depthTest={false}
        depthWrite={false}
        renderOrder={renderOrder}
      />
    </>
  )
}

function MarkerSpheres({ track, index }: { track: TrackPoint[]; index: number }) {
  const pos: [number, number, number] = [track[index].x, TRACK_LINE_Y, -track[index].y]

  return (
    <>
      <ScreenSizeDot
        position={pos}
        diameterPx={VISIBLE_DOT_PX * CLICK_MULTIPLIER}
        color={INVALID_COLOR}
        opacity={0}
        renderOrder={10}
      />
      <ScreenSizeDot
        position={pos}
        diameterPx={VISIBLE_DOT_PX}
        color={INVALID_COLOR}
        opacity={1}
        renderOrder={11}
      />
    </>
  )
}

export const TrackEditorScene = forwardRef<TrackEditorSceneHandle, TrackEditorSceneProps>(
  function TrackEditorScene(props, ref) {
    const {
      cones,
      track,
      showCones,
      showTrack,
      selectedId,
      onSelect,
      onMove,
      onUpdateTrack,
      onInvalidDrag,
      validateTrackDrag,
      onCommitConeDrag,
      onCommitTrackDrag,
      onAddCone,
      coneScale = 1.0,
    } = props

    const cameraRef = useRef<CameraControllerHandle | null>(null)
    const carRenderPoseRef = useRef(createCarRenderPose())

    const [trackSelected, setTrackSelected] = useState(false)
    const [sectorStartIndex, setSectorStartIndex] = useState<number | null>(null)
    const [sectorEndIndex, setSectorEndIndex] = useState<number | null>(null)
    const draggingRef = useRef(false)
    const dragAnchorRef = useRef<THREE.Vector3 | null>(null)
    const lastDragPointRef = useRef<THREE.Vector3 | null>(null)
    const sectorIndicesRef = useRef<number[] | null>(null)
    const sectorOriginalRef = useRef<TrackPoint[] | null>(null)
    const sectorDraftRef = useRef<TrackPoint[] | null>(null)
    const ignoreGroundClickRef = useRef(false)
    const invalidXTimerRef = useRef<number | null>(null)
    const coneDragIdRef = useRef<string | null>(null)
    const coneDragOriginalRef = useRef<{ x: number; y: number } | null>(null)
    const coneDragMovedRef = useRef(false)
    const placingConeColorRef = useRef<ConeColor | null>(null)

    const [showInvalidX, setShowInvalidX] = useState(false)
    const [invalidXPosition, setInvalidXPosition] = useState<THREE.Vector3 | null>(null)
    const [draggingConeId, setDraggingConeId] = useState<string | null>(null)
    const [placingCone, setPlacingCone] = useState<ConeData | null>(null)

    const cancelConePlacement = useCallback(() => {
      placingConeColorRef.current = null
      setPlacingCone(null)
      cameraRef.current?.setOrbitEnabled(true)
      document.body.style.cursor = ''
    }, [])

    const startConePlacement = useCallback((color: ConeColor) => {
      placingConeColorRef.current = color
      setPlacingCone({ id: 'placing-cone', x: 0, y: 0, color, source: 'manual' })
      cameraRef.current?.setOrbitEnabled(false)
      document.body.style.cursor = 'grabbing'
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        recenter: () => cameraRef.current?.recenter(),
        startConePlacement,
      }),
      [startConePlacement],
    )

    const canEditTrack = showTrack && track.length >= 2
    const isTrackEditing = trackSelected && canEditTrack
    const cameraCenterline = useMemo<Vec3[]>(() => {
      const points = track.length >= 2 ? track : cones
      return points.map((point) => ({ x: point.x, y: point.y, z: point.z ?? 0 }))
    }, [cones, track])
    const cameraCones = useMemo<ConeDatum[]>(
      () =>
        cones.map((cone) => ({
          position: { x: cone.x, y: cone.y, z: cone.z ?? 0 },
          startingPosition: { x: cone.x, y: cone.y, z: cone.z ?? 0 },
          orientation: { x: 0, y: 0, z: 0, w: 1 },
          color: cone.color,
        })),
      [cones],
    )
    const cameraHalfWidth = useMemo(
      () => (track.length >= 2 ? estimateTrackHalfWidth(cameraCenterline, cameraCones) : 0),
      [cameraCenterline, cameraCones, track.length],
    )

    // Start/finish line.
    const startFinishLinePoints = useMemo(() => {
      if (!showTrack || track.length < 2 || cameraHalfWidth <= 0) return null

      const bigOranges = cones.filter((c) => c.color === CONE_COLOR_ORANGE_BIG)
      if (bigOranges.length < 2) return null

      // Hide the start/finish line when any big orange cone is more than 3.0m
      // from the start/finish line segment, or big orange cones are missing from
      // one side of the track (checked on every recomputation, including after
      // drag, delete, and place).
      if (getOrangeConesDistanceViolation(cones) !== null) return null
      if (getBigOrangeConeSidesViolation(cones, track) !== null) return null

      // Centroid of the big-orange cones.
      let midX = 0
      let midY = 0
      for (const c of bigOranges) {
        midX += c.x
        midY += c.y
      }
      midX /= bigOranges.length
      midY /= bigOranges.length

      // Closest centerline point.
      let bestIdx = 0
      let bestDist = Number.POSITIVE_INFINITY
      for (let i = 0; i < track.length; i++) {
        const dx = track[i].x - midX
        const dy = track[i].y - midY
        const d = dx * dx + dy * dy
        if (d < bestDist) {
          bestDist = d
          bestIdx = i
        }
      }

      // Forward at closest point.
      const prev = track[(bestIdx - 1 + track.length) % track.length]
      const nxt = track[(bestIdx + 1) % track.length]
      const fx = nxt.x - prev.x
      const fy = nxt.y - prev.y
      const fLen = Math.sqrt(fx * fx + fy * fy)
      if (fLen < 1e-6) return null

      // Forward unit vector.
      const ux = fx / fLen
      const uz = -fy / fLen

      // Closest point in three.js.
      const cx = track[bestIdx].x
      const cz = -track[bestIdx].y

      // Perpendicular direction.
      const perpX = -uz
      const perpZ = ux

      const hw = cameraHalfWidth
      const y = TRACK_LINE_Y
      const left = new THREE.Vector3(cx + perpX * hw, y, cz + perpZ * hw)
      const right = new THREE.Vector3(cx - perpX * hw, y, cz - perpZ * hw)

      return [left, right]
    }, [cones, track, showTrack, cameraHalfWidth])

    // Checkerboard squares on either side of the start/finish line, replicating
    // the look of a racing timing line.
    const startFinishCheckerboard = useMemo(() => {
      if (!startFinishLinePoints || startFinishLinePoints.length < 2) return null
      return computeCheckerboardSquares(
        [startFinishLinePoints[0], startFinishLinePoints[1]],
        CHECKER_SQUARE_SIZE,
      )
    }, [startFinishLinePoints])

    const isSectorReady = sectorStartIndex !== null && sectorEndIndex !== null
    const isSectorEditing = canEditTrack && (isSectorReady || sectorStartIndex !== null)
    const isOrbitingLocked = isSectorEditing || draggingConeId !== null || placingCone !== null

    const pickClosestTrackIndex = useCallback(
      (x: number, y: number) => {
        let bestIndex = 0
        let bestDist = Number.POSITIVE_INFINITY
        track.forEach((point, index) => {
          const dx = point.x - x
          const dy = point.y - y
          const dist = dx * dx + dy * dy
          if (dist < bestDist) {
            bestDist = dist
            bestIndex = index
          }
        })
        return bestIndex
      },
      [track],
    )

    const trackLineWidth = isTrackEditing ? 2 : 1

    const fullCenterlineCurve = useMemo(() => {
      if (!canEditTrack) return null
      const controls = track.map((p) => new THREE.Vector3(p.x, TRACK_LINE_Y, -p.y))
      const curve = new THREE.CatmullRomCurve3(controls, true, 'centripetal', 0.5)
      return curve.getPoints(Math.max(track.length * 8, 64))
    }, [track, canEditTrack])

    const sectorArcs = useMemo(() => {
      if (!isSectorReady || !canEditTrack) return null
      const paths = getSectorPaths(sectorStartIndex!, sectorEndIndex!, track.length)
      if (!paths) return null
      return {
        redPoints: sampleTrackArc(paths.shorter, track, 4),
        whitePoints: sampleTrackArc(paths.longer, track, 4),
      }
    }, [isSectorReady, canEditTrack, sectorStartIndex, sectorEndIndex, track])

    const handleTrackPointerDown = useCallback(
      (point: THREE.Vector3) => {
        if (!canEditTrack) return
        ignoreGroundClickRef.current = true
        onSelect(null)
        const idx = pickClosestTrackIndex(point.x, -point.z)
        if (sectorStartIndex === null) {
          setSectorStartIndex(idx)
          setTrackSelected(true)
          return
        }
        if (sectorEndIndex === null) {
          setSectorEndIndex(idx)
          setTrackSelected(true)
          return
        }
        const paths = getSectorPaths(sectorStartIndex, sectorEndIndex, track.length)
        if (!paths || paths.shorter.length < 2) return
        draggingRef.current = true
        dragAnchorRef.current = point.clone()
        lastDragPointRef.current = point.clone()
        sectorIndicesRef.current = paths.shorter
        sectorOriginalRef.current = track.map((p) => ({ ...p }))
        sectorDraftRef.current = null
        if (invalidXTimerRef.current !== null) {
          window.clearTimeout(invalidXTimerRef.current)
          invalidXTimerRef.current = null
        }
        setShowInvalidX(false)
        setInvalidXPosition(null)
      },
      [canEditTrack, onSelect, pickClosestTrackIndex, sectorStartIndex, sectorEndIndex, track],
    )

    const bendSectorBy = (dx: number, dy: number) => {
      if (!isSectorReady || !sectorIndicesRef.current || !sectorOriginalRef.current) return
      const indices = sectorIndicesRef.current
      const original = sectorOriginalRef.current
      const count = indices.length
      if (count < 2) return
      const next = track.map((p) => ({ ...p }))
      const protectsBoundaryNeighbors = count >= 6
      indices.forEach((index, localIndex) => {
        const t = localIndex / (count - 1)
        const isBoundaryNeighbor = localIndex === 1 || localIndex === count - 2
        const weight =
          protectsBoundaryNeighbors && isBoundaryNeighbor
            ? 0
            : SECTOR_BEND_WEIGHT_GAIN * t * t * (1 - t) * (1 - t)
        next[index].x = original[index].x + dx * weight
        next[index].y = original[index].y + dy * weight
      })

      const smoothed = next.map((p) => ({ ...p }))
      for (let i = 1; i < count - 1; i += 1) {
        if (protectsBoundaryNeighbors && (i === 1 || i === count - 2)) continue
        const pi = indices[i]
        const pp = indices[i - 1]
        const pn = indices[i + 1]
        const ax = (next[pp].x + next[pn].x) / 2
        const ay = (next[pp].y + next[pn].y) / 2
        smoothed[pi].x = (next[pi].x + ax) / 2
        smoothed[pi].y = (next[pi].y + ay) / 2
      }

      sectorDraftRef.current = smoothed
      onUpdateTrack(smoothed)
    }

    const clearInvalidX = () => {
      if (invalidXTimerRef.current !== null) {
        window.clearTimeout(invalidXTimerRef.current)
        invalidXTimerRef.current = null
      }
      setShowInvalidX(false)
      setInvalidXPosition(null)
    }

    const clearSectorSelection = () => {
      setSectorStartIndex(null)
      setSectorEndIndex(null)
      setTrackSelected(false)
      draggingRef.current = false
      dragAnchorRef.current = null
      lastDragPointRef.current = null
      sectorIndicesRef.current = null
      sectorOriginalRef.current = null
      sectorDraftRef.current = null
      coneDragIdRef.current = null
      coneDragOriginalRef.current = null
      placingConeColorRef.current = null
      setPlacingCone(null)
      setDraggingConeId(null)
      clearInvalidX()
    }

    const flashInvalidX = (position: THREE.Vector3) => {
      setInvalidXPosition(position.clone())
      setShowInvalidX(true)
      if (invalidXTimerRef.current !== null) window.clearTimeout(invalidXTimerRef.current)
      invalidXTimerRef.current = window.setTimeout(() => {
        setShowInvalidX(false)
        setInvalidXPosition(null)
        invalidXTimerRef.current = null
      }, INVALID_X_DURATION_MS)
    }

    const eventPoint = (ev: unknown): THREE.Vector3 | null => {
      if (!ev || typeof ev !== 'object' || !('point' in ev)) return null
      const point = (ev as { point?: unknown }).point
      return point instanceof THREE.Vector3 ? point : null
    }

    const endDrag = (ev?: unknown) => {
      document.body.style.cursor = ''
      const pointerPosition = eventPoint(ev)
      const wasDraggingSector = draggingRef.current
      const sectorOriginal = sectorOriginalRef.current
      const sectorDraft = sectorDraftRef.current
      const lastDragPoint = lastDragPointRef.current
      draggingRef.current = false
      dragAnchorRef.current = null
      lastDragPointRef.current = null
      sectorIndicesRef.current = null
      sectorOriginalRef.current = null
      sectorDraftRef.current = null

      if (wasDraggingSector && sectorOriginal) {
        const validationFailure = validateTrackDrag?.(sectorDraft ?? track) ?? null
        if (validationFailure) {
          const invalidXPosition = pointerPosition ?? lastDragPoint
          onUpdateTrack(sectorOriginal)
          onInvalidDrag?.(validationFailure)
          if (invalidXPosition) flashInvalidX(invalidXPosition)
        } else {
          onCommitTrackDrag?.(sectorOriginal)
        }
      }

      const coneId = coneDragIdRef.current
      const coneOriginal = coneDragOriginalRef.current
      const coneMoved = coneDragMovedRef.current
      coneDragIdRef.current = null
      coneDragOriginalRef.current = null
      coneDragMovedRef.current = false

      if (coneId && coneMoved) {
        const c = cones.find((cc) => cc.id === coneId)
        if (c && coneOriginal) {
          const clearance = CAR_HALF_WIDTH_M + CONE_FOOTPRINT_RADIUS[c.color]
          const minDistSq = clearance * clearance
          let tooClose = false
          for (let i = 0; i < track.length; i++) {
            if (pointSegmentDistanceSq(c, track[i], track[(i + 1) % track.length]) < minDistSq) {
              tooClose = true
              break
            }
          }
          if (tooClose) {
            onMove(coneId, coneOriginal.x, coneOriginal.y)
            if (pointerPosition) flashInvalidX(pointerPosition)
          } else {
            onCommitConeDrag?.(coneId, coneOriginal.x, coneOriginal.y)
          }
        }
      }
      setDraggingConeId(null)
    }

    const trackClickProps = useMemo(
      () => ({
        onPointerEnter: () => {
          document.body.style.cursor = 'pointer'
        },
        onPointerLeave: () => {
          document.body.style.cursor = ''
        },
        onPointerDown: (ev: { stopPropagation: () => void; point: THREE.Vector3 }) => {
          ev.stopPropagation()
          handleTrackPointerDown(ev.point)
        },
      }),
      [handleTrackPointerDown],
    )

    return (
      <Canvas
        className={styles.canvas}
        camera={{
          position: DEFAULT_CAMERA_POSITION,
          fov: DEFAULT_CAMERA_FOV,
          near: CAMERA_NEAR,
          far: CAMERA_FAR,
        }}
        onPointerMissed={() => {
          if (placingConeColorRef.current) return
          clearSectorSelection()
          onSelect(null)
        }}
        onPointerUp={endDrag}
        onContextMenu={(ev) => {
          if (!placingConeColorRef.current) return
          ev.nativeEvent.preventDefault()
          ev.stopPropagation()
          cancelConePlacement()
        }}
        onCreated={({ gl }) => {
          gl.setClearColor(SCENE_BG)
        }}
      >
        <ambientLight intensity={0.7} />
        <directionalLight intensity={0.8} position={[5, 10, 5]} />

        <InfiniteGrid size1={1} size2={5} color={GRID_DEFAULT_COLOR} distance={200} />

        {sectorArcs ? (
          <>
            {sectorArcs.whitePoints.length >= 2 && (
              <ClickableLine
                points={sectorArcs.whitePoints}
                color={CENTERLINE_COLOR}
                lineWidth={trackLineWidth}
                renderOrder={10}
                clickTargetProps={trackClickProps}
              />
            )}
            {sectorArcs.redPoints.length >= 2 && (
              <ClickableLine
                points={sectorArcs.redPoints}
                color={INVALID_COLOR}
                lineWidth={trackLineWidth}
                renderOrder={11}
                clickTargetProps={trackClickProps}
              />
            )}
          </>
        ) : fullCenterlineCurve ? (
          <ClickableLine
            points={fullCenterlineCurve}
            color={CENTERLINE_COLOR}
            lineWidth={trackLineWidth}
            renderOrder={10}
            clickTargetProps={trackClickProps}
          />
        ) : null}

        {startFinishLinePoints &&
          startFinishLinePoints.length >= 2 &&
          startFinishCheckerboard &&
          startFinishCheckerboard.squares.map((sq, i) => (
            <mesh
              key={i}
              position={sq.pos}
              rotation={[0, startFinishCheckerboard.angleY, 0]}
              renderOrder={CHECKER_SQUARE_RENDER_ORDER}
            >
              <boxGeometry
                args={[CHECKER_SQUARE_SIZE, CHECKER_SQUARE_THICKNESS, CHECKER_SQUARE_SIZE]}
              />
              <meshBasicMaterial color={sq.color} depthWrite={false} toneMapped={false} />
            </mesh>
          ))}

        {showInvalidX && invalidXPosition && (
          <Html position={invalidXPosition} center className={styles['track-invalid-x-html']}>
            <span className={styles['track-invalid-x']}>&#x2715;</span>
          </Html>
        )}

        {sectorStartIndex !== null && (
          <group {...trackClickProps}>
            <MarkerSpheres track={track} index={sectorStartIndex} />
          </group>
        )}
        {sectorEndIndex !== null && (
          <group {...trackClickProps}>
            <MarkerSpheres track={track} index={sectorEndIndex} />
          </group>
        )}

        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(ev) => {
            if (ignoreGroundClickRef.current) {
              ignoreGroundClickRef.current = false
              return
            }
            if (placingConeColorRef.current) {
              ev.stopPropagation()
              onAddCone?.(placingConeColorRef.current, ev.point.x, -ev.point.z)
              cancelConePlacement()
              return
            }
            if (isSectorEditing) {
              ev.stopPropagation()
              clearSectorSelection()
              return
            }
            onSelect(null)
          }}
          onContextMenu={(ev) => {
            if (!placingConeColorRef.current) return
            ev.stopPropagation()
            cancelConePlacement()
          }}
          onPointerMove={(ev) => {
            if (placingConeColorRef.current) {
              document.body.style.cursor = 'grabbing'
              ev.stopPropagation()
              setPlacingCone((cone) => (cone ? { ...cone, x: ev.point.x, y: -ev.point.z } : cone))
              return
            }
            if (coneDragIdRef.current) {
              document.body.style.cursor = 'grabbing'
              ev.stopPropagation()
              const nx = ev.point.x
              const ny = -ev.point.z
              if (!wouldOverlapCone(cones, coneDragIdRef.current, nx, ny)) {
                onMove(coneDragIdRef.current, nx, ny)
                coneDragMovedRef.current = true
              }
              return
            }
            if (isSectorReady && draggingRef.current) {
              document.body.style.cursor = 'grabbing'
              ev.stopPropagation()
              const p = ev.point
              lastDragPointRef.current = p.clone()
              if (!dragAnchorRef.current) {
                dragAnchorRef.current = p.clone()
                return
              }
              const dx = p.x - dragAnchorRef.current.x
              const dy = dragAnchorRef.current.z - p.z
              if (dx === 0 && dy === 0) return
              bendSectorBy(dx, dy)
            }
          }}
          onPointerUp={endDrag}
        >
          <planeGeometry args={[300, 300]} />
          <meshStandardMaterial transparent opacity={0} />
        </mesh>

        {placingCone && (
          <group position={[placingCone.x, 0, -placingCone.y]}>
            <ConeMesh cone={placingCone} dragging scaleFactor={coneScale} />
            <ScreenSizeDot
              position={[0, CONE_CLICK_TARGET_Y, 0]}
              diameterPx={CONE_CLICK_TARGET_PX}
              color={INVALID_COLOR}
              opacity={0}
              renderOrder={12}
            />
          </group>
        )}

        {showCones &&
          cones.map((cone) => (
            <group
              key={cone.id}
              position={[cone.x, 0, -cone.y]}
              onPointerEnter={() => {
                if (!coneDragIdRef.current) document.body.style.cursor = 'grab'
              }}
              onPointerLeave={() => {
                if (!coneDragIdRef.current) document.body.style.cursor = ''
              }}
              onPointerDown={(ev) => {
                ev.stopPropagation()
                clearSectorSelection()
                onSelect(cone.id)
                coneDragIdRef.current = cone.id
                coneDragOriginalRef.current = { x: cone.x, y: cone.y }
                coneDragMovedRef.current = false
                cameraRef.current?.setOrbitEnabled(false)
                setDraggingConeId(cone.id)
                ignoreGroundClickRef.current = true
              }}
              onPointerUp={(ev) => {
                if (coneDragIdRef.current !== cone.id) return
                ev.stopPropagation()
                endDrag(ev)
              }}
            >
              <ConeMesh
                cone={cone}
                selected={cone.id === selectedId}
                dragging={cone.id === draggingConeId}
                scaleFactor={coneScale}
              />
              <ScreenSizeDot
                position={[0, CONE_CLICK_TARGET_Y, 0]}
                diameterPx={CONE_CLICK_TARGET_PX}
                color={INVALID_COLOR}
                opacity={0}
                renderOrder={12}
              />
            </group>
          ))}

        <CameraController
          ref={cameraRef}
          carRenderPoseRef={carRenderPoseRef}
          active={false}
          forceMode="free"
          orbitDisabled={isOrbitingLocked}
          centerline={cameraCenterline}
          halfWidth={cameraHalfWidth}
        />
      </Canvas>
    )
  },
)
