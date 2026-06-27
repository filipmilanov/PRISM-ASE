import { useEffect, useMemo, memo } from 'react'
import * as THREE from 'three'
import {
  GEOMETRY_ARC_LENGTH_EPSILON,
  SHADING_ACTIVE_COLOR,
  SHADING_ACTIVE_OPACITY,
  SHADING_GROUP_OFFSET_Y,
  SHADING_HOVER_COLOR,
  SHADING_HOVER_OPACITY,
  SHADING_SELECTED_COLOR,
  SHADING_SELECTED_OPACITY,
} from '../../constants'
import { enuPositionToThree } from './coords'
import {
  computeCumulativeLengths,
  computeCrossSectionEndpoints,
  createClosedLoopPoints,
  getPointAndDirectionAtS,
} from './trackBorders'
import { crossSectionAtS, type ConeBoundaryModel } from './coneBorders'
import type { TrackSegment } from './trackSegments'
import type { Vec3 } from '../../zenoh/types'

interface SegmentShadingProps {
  centerlinePoints: Vec3[]
  halfWidth: number
  segments: TrackSegment[]
  hoveredSegmentIndex: number | null
  selectedSegmentIndex: number | null
  activeSegmentIndex: number | null
  coneBoundaries?: ConeBoundaryModel | null
}

/** Closed-loop centerline plus arc lengths, segment-independent, computed once. */
interface TrackGeom {
  pts: THREE.Vector3[]
  cumulativeLengths: number[]
  totalLength: number
}

/**
 * Renders the hovered segment as one or more track-aligned triangle strips.
 * Wrapped segments are split into separate strips so triangles never bridge
 * across the start-finish line into neighboring segments.
 *
 * Takes the precomputed (segment-independent) `trackGeom` so a change of the
 * active segment only rebuilds the one strip, not the whole centerline.
 */
function buildSegmentGeometries(
  trackGeom: TrackGeom | null,
  halfWidth: number,
  segments: TrackSegment[],
  index: number | null,
  coneBoundaries?: ConeBoundaryModel | null,
): THREE.BufferGeometry[] {
  if (index === null || trackGeom === null || halfWidth <= 0) return []

  const segment = segments[index]
  if (!segment) return []

  const { pts, cumulativeLengths, totalLength } = trackGeom

  const ranges =
    segment.s0 <= segment.s1
      ? [[segment.s0, segment.s1] as const]
      : [[segment.s0, 1] as const, [0, segment.s1] as const]

  return ranges
    .map(([startS, endS]) =>
      buildStripGeometry(
        pts,
        cumulativeLengths,
        totalLength,
        halfWidth,
        startS,
        endS,
        coneBoundaries,
      ),
    )
    .filter((geometry): geometry is THREE.BufferGeometry => geometry !== null)
}

export const SegmentShading = memo(function SegmentShading({
  centerlinePoints,
  halfWidth,
  segments,
  hoveredSegmentIndex,
  selectedSegmentIndex,
  activeSegmentIndex,
  coneBoundaries,
}: SegmentShadingProps) {
  // Segment-independent: only recomputed when the (static) centerline changes,
  // so an active-segment change doesn't reprocess the whole centerline.
  const trackGeom = useMemo<TrackGeom | null>(() => {
    if (centerlinePoints.length < 2) return null
    const pts = createClosedLoopPoints(centerlinePoints.map((p) => enuPositionToThree(p)))
    const cumulativeLengths = computeCumulativeLengths(pts)
    const totalLength = cumulativeLengths[cumulativeLengths.length - 1]
    if (pts.length < 2 || totalLength < GEOMETRY_ARC_LENGTH_EPSILON) return null
    return { pts, cumulativeLengths, totalLength }
  }, [centerlinePoints])

  const hoveredGeometries = useMemo(
    () =>
      hoveredSegmentIndex !== null && hoveredSegmentIndex !== selectedSegmentIndex
        ? buildSegmentGeometries(
            trackGeom,
            halfWidth,
            segments,
            hoveredSegmentIndex,
            coneBoundaries,
          )
        : [],
    [trackGeom, halfWidth, segments, hoveredSegmentIndex, selectedSegmentIndex, coneBoundaries],
  )

  const selectedGeometries = useMemo(
    () =>
      selectedSegmentIndex !== null
        ? buildSegmentGeometries(
            trackGeom,
            halfWidth,
            segments,
            selectedSegmentIndex,
            coneBoundaries,
          )
        : [],
    [trackGeom, halfWidth, segments, selectedSegmentIndex, coneBoundaries],
  )

  const activeGeometries = useMemo(
    () =>
      activeSegmentIndex !== null &&
      activeSegmentIndex !== hoveredSegmentIndex &&
      activeSegmentIndex !== selectedSegmentIndex
        ? buildSegmentGeometries(trackGeom, halfWidth, segments, activeSegmentIndex, coneBoundaries)
        : [],
    [
      trackGeom,
      halfWidth,
      segments,
      activeSegmentIndex,
      hoveredSegmentIndex,
      selectedSegmentIndex,
      coneBoundaries,
    ],
  )

  // Dispose GPU buffers on memo recompute or unmount. Geometries are created
  // imperatively and passed as props: r3f does not auto-dispose them. One
  // effect per array so each disposes only the geometries it owns; disposing
  // geometries still referenced by another category would cause visual artifacts.
  useEffect(() => () => hoveredGeometries.forEach((g) => g.dispose()), [hoveredGeometries])
  useEffect(() => () => selectedGeometries.forEach((g) => g.dispose()), [selectedGeometries])
  useEffect(() => () => activeGeometries.forEach((g) => g.dispose()), [activeGeometries])

  if (
    hoveredGeometries.length === 0 &&
    selectedGeometries.length === 0 &&
    activeGeometries.length === 0
  )
    return null

  return (
    <group position={[0, SHADING_GROUP_OFFSET_Y, 0]}>
      {activeGeometries.map((geometry, i) => (
        <mesh key={`active-${i}`} geometry={geometry}>
          <meshBasicMaterial
            color={SHADING_ACTIVE_COLOR}
            transparent
            opacity={SHADING_ACTIVE_OPACITY}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ))}
      {hoveredGeometries.map((geometry, i) => (
        <mesh key={`hover-${i}`} geometry={geometry}>
          <meshBasicMaterial
            color={SHADING_HOVER_COLOR}
            transparent
            opacity={SHADING_HOVER_OPACITY}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ))}
      {selectedGeometries.map((geometry, i) => (
        <mesh key={`sel-${i}`} geometry={geometry}>
          <meshBasicMaterial
            color={SHADING_SELECTED_COLOR}
            transparent
            opacity={SHADING_SELECTED_OPACITY}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  )
})

function buildStripGeometry(
  points: THREE.Vector3[],
  cumulativeLengths: number[],
  totalLength: number,
  halfWidth: number,
  startS: number,
  endS: number,
  coneBoundaries?: ConeBoundaryModel | null,
): THREE.BufferGeometry | null {
  const sections = buildSections(
    points,
    cumulativeLengths,
    totalLength,
    halfWidth,
    startS,
    endS,
    coneBoundaries,
  )
  if (sections.length < 2) return null

  const vertices: number[] = []
  const push = (point: THREE.Vector3) => {
    vertices.push(point.x, point.y, point.z)
  }

  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i]
    const b = sections[i + 1]
    push(a.right)
    push(b.right)
    push(b.left)
    push(a.right)
    push(b.left)
    push(a.left)
  }

  if (vertices.length < 18) return null

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.computeBoundingSphere()
  return geometry
}

function buildSections(
  points: THREE.Vector3[],
  cumulativeLengths: number[],
  totalLength: number,
  halfWidth: number,
  startS: number,
  endS: number,
  coneBoundaries?: ConeBoundaryModel | null,
): Array<{ left: THREE.Vector3; right: THREE.Vector3 }> {
  const sampleS = [startS]
  for (let i = 1; i < cumulativeLengths.length - 1; i++) {
    const s = cumulativeLengths[i] / totalLength
    if (s > startS && s < endS) sampleS.push(s)
  }
  sampleS.push(endS)

  // Use cone-derived cross-sections when the model is available.
  if (coneBoundaries) {
    const sections: Array<{ left: THREE.Vector3; right: THREE.Vector3 }> = []
    for (const s of sampleS) {
      sections.push(crossSectionAtS(coneBoundaries, s))
    }
    return sections
  }

  const sections: Array<{ left: THREE.Vector3; right: THREE.Vector3 }> = []
  for (const s of sampleS) {
    const pointAndDirection = getPointAndDirectionAtS(points, cumulativeLengths, totalLength, s)
    if (!pointAndDirection) continue
    sections.push(
      computeCrossSectionEndpoints(pointAndDirection.point, pointAndDirection.direction, halfWidth),
    )
  }
  return sections
}
