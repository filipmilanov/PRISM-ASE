import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Line } from '@react-three/drei'
import { useThree, useFrame } from '@react-three/fiber'
import { enuPositionToThree } from './coords'
import type { Vec3 } from '../../zenoh/types'
import { RACELINE_COLOR } from '../../constants'

const TRACK_LINE_Y = 0.02
const CLICK_TARGET_LINE_WIDTH = 12
const INVALID_COLOR = '#ff4444'
const VISIBLE_DOT_PX = 9
const CLICK_MULTIPLIER = 6
const SAMPLE_RESOLUTION = 4
const EDIT_LINE_WIDTH = 1.0
const HIGHLIGHT_LINE_WIDTH = 1.0

export interface EditableRacelineOverlayProps {
  /** ENU raceline points. */
  raceline: Vec3[]
  /** Index of the first selected control point. */
  sectorStartIndex: number | null
  /** Index of the second selected control point. */
  sectorEndIndex: number | null
  /** True while a bend drag is in progress. */
  isDragging: boolean
  /** Pointer down on the raceline. */
  onPointerDown: (point: THREE.Vector3) => void
  /** Pointer move during a drag. */
  onPointerMove: (point: THREE.Vector3) => void
  /** Pointer up during a drag. */
  onPointerUp: () => void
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

function sampleRacelineArc(
  indices: number[],
  points3d: THREE.Vector3[],
  resolution: number,
): THREE.Vector3[] {
  if (indices.length < 2) return []
  const n = points3d.length

  if (n < 3) {
    const controls = indices.map((i) => points3d[i])
    const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal', 0.5)
    return curve.getPoints(Math.max(indices.length * resolution, 32))
  }

  const start = indices[0]
  const end = indices[indices.length - 1]
  const second = indices[1]
  const step = second === (start + 1) % n ? 1 : -1
  const guardBefore = (start - step + n) % n
  const guardAfter = (end + step + n) % n
  const guardedIndices = [guardBefore, ...indices, guardAfter]
  const controls = guardedIndices.map((i) => points3d[i])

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

// Sub-components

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

function MarkerSpheres({
  points3d,
  index,
}: {
  points3d: THREE.Vector3[]
  index: number
}) {
  const p = points3d[index]
  const pos: [number, number, number] = [p.x, p.y, p.z]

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

export function EditableRacelineOverlay({
  raceline,
  sectorStartIndex,
  sectorEndIndex,
  isDragging,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: EditableRacelineOverlayProps) {
  const points3d = useMemo(
    () => raceline.map((p) => enuPositionToThree(p)),
    [raceline],
  )

  const sectorReady =
    sectorStartIndex !== null &&
    sectorEndIndex !== null &&
    sectorStartIndex !== sectorEndIndex

  // Sector arcs.
  const sectorData = useMemo(() => {
    if (!sectorReady) return null
    const paths = getSectorPaths(sectorStartIndex!, sectorEndIndex!, points3d.length)
    if (!paths || paths.shorter.length < 2) return null
    return {
      shorter: sampleRacelineArc(paths.shorter, points3d, SAMPLE_RESOLUTION),
      longer: sampleRacelineArc(paths.longer, points3d, SAMPLE_RESOLUTION),
    }
  }, [sectorReady, sectorStartIndex, sectorEndIndex, points3d])

  const fullRacelineCurve = useMemo(() => {
    // Closed-loop curve.
    const controls =
      points3d.length >= 2
        ? [...points3d, points3d[0]]
        : points3d
    if (controls.length < 2) return [] as THREE.Vector3[]
    const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal', 0.5)
    return curve.getPoints(Math.max(points3d.length * SAMPLE_RESOLUTION, 64))
  }, [points3d])

  // Invisible click target, offset above raceline.
  const clickTargetLinePoints = useMemo(() => {
    return fullRacelineCurve.map(
      (p) => new THREE.Vector3(p.x, p.y + 0.002, p.z),
    )
  }, [fullRacelineCurve])

  const handlePointerDown = (ev: { stopPropagation: () => void; point: THREE.Vector3 }) => {
    ev.stopPropagation()
    onPointerDown(ev.point)
  }

  if (points3d.length < 2) return null

  return (
    <group>
      {/* Full raceline, orange. */}
      {fullRacelineCurve.length >= 2 && (
        <Line
          points={fullRacelineCurve}
          color={RACELINE_COLOR}
          lineWidth={EDIT_LINE_WIDTH}
          transparent
          depthTest={false}
          depthWrite={false}
          renderOrder={8}
        />
      )}

      {/* Invisible click target for sector selection and drag start. */}
      {clickTargetLinePoints.length >= 2 && (
        <Line
          points={clickTargetLinePoints}
          lineWidth={CLICK_TARGET_LINE_WIDTH}
          transparent
          opacity={0}
          depthTest={false}
          depthWrite={false}
          renderOrder={7}
          onPointerDown={handlePointerDown}
        />
      )}

      {/* Marker at sectorStartIndex. */}
      {sectorStartIndex !== null && sectorEndIndex === null && (
        <MarkerSpheres points3d={points3d} index={sectorStartIndex} />
      )}

      {/* Shorter arc (red) with end markers. */}
      {sectorReady && sectorData && (
        <>
          {/* Editable arc, red. */}
          {sectorData.shorter.length >= 2 && (
            <Line
              points={sectorData.shorter}
              color={INVALID_COLOR}
              lineWidth={HIGHLIGHT_LINE_WIDTH}
              transparent
              depthTest={false}
              depthWrite={false}
              renderOrder={10}
              onPointerDown={handlePointerDown}
            />
          )}
          <MarkerSpheres points3d={points3d} index={sectorStartIndex!} />
          <MarkerSpheres points3d={points3d} index={sectorEndIndex!} />
        </>
      )}

      {/* Drag interaction plane. */}
      {isDragging && (
        <mesh
          position={[0, TRACK_LINE_Y, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          onPointerMove={(ev) => {
            ev.stopPropagation()
            onPointerMove(ev.point)
          }}
          onPointerUp={(ev) => {
            ev.stopPropagation()
            onPointerUp()
          }}
          renderOrder={100}
        >
          <planeGeometry args={[10000, 10000]} />
          <meshBasicMaterial
            transparent
            opacity={0}
            depthTest={false}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  )
}
