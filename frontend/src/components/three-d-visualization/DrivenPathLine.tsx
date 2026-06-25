import { memo, useEffect, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { LineMaterial, LineSegments2, LineSegmentsGeometry } from 'three-stdlib'
import type { DrivenPathBuffer } from './useDrivenPathRecorder'
import { DRIVEN_PATH_COLOR, DRIVEN_PATH_LINE_LIFT, DRIVEN_PATH_LINE_WIDTH } from '../../constants'

const UPDATE_EVERY_N_FRAMES = 4 // ~15 Hz
const INITIAL_SEGMENT_CAPACITY = 256

type LineSegmentsGeometryWithInstanceCap = LineSegmentsGeometry & {
  _maxInstanceCount?: number
}

const PATH_RENDER_ORDER = 1

interface DrivenPathLineProps {
  bufferRef: MutableRefObject<DrivenPathBuffer>
  enabled: boolean
}

export const DrivenPathLine = memo(function DrivenPathLine({
  bufferRef,
  enabled,
}: DrivenPathLineProps) {
  const { size } = useThree()
  const tickRef = useRef(0)
  const lastVersionRef = useRef(-1)
  const segmentCapacityRef = useRef(INITIAL_SEGMENT_CAPACITY)

  // Stable initial buffer — created once, replaced at runtime by ensureSegmentCapacity.
  const initialPositions = useMemo(() => new Float32Array(INITIAL_SEGMENT_CAPACITY * 6), [])
  const positionsRef = useRef(initialPositions)

  const { line, geometry, material } = useMemo(() => {
    const geometry = new LineSegmentsGeometry()
    geometry.setPositions(initialPositions)
    setMaxInstanceCount(geometry, INITIAL_SEGMENT_CAPACITY)
    geometry.instanceCount = 0

    const material = new LineMaterial({
      color: new THREE.Color(DRIVEN_PATH_COLOR).getHex(),
      linewidth: DRIVEN_PATH_LINE_WIDTH,
      transparent: true,
      depthWrite: false,
    })

    const line = new LineSegments2(geometry, material)
    line.frustumCulled = false
    line.renderOrder = PATH_RENDER_ORDER
    line.visible = false
    return { line, geometry, material }
  }, [initialPositions])

  // Copy the memoized objects into refs so the rAF callback can mutate them
  // without violating react-hooks/immutability (same pattern as CarModel).
  const lineRef = useRef<LineSegments2 | null>(null)
  const geometryRef = useRef<LineSegmentsGeometry | null>(null)
  const materialRef = useRef<LineMaterial | null>(null)

  useEffect(() => {
    lineRef.current = line
    geometryRef.current = geometry
    materialRef.current = material
  }, [line, geometry, material])

  useEffect(() => {
    material.resolution.set(size.width, size.height)
  }, [material, size.width, size.height])

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  useFrame(() => {
    const curLine = lineRef.current
    const curGeom = geometryRef.current
    if (!curLine || !curGeom) return

    tickRef.current++

    if (tickRef.current % UPDATE_EVERY_N_FRAMES !== 0) return

    const buf = bufferRef.current
    if (buf.version === lastVersionRef.current) return
    lastVersionRef.current = buf.version

    if (!enabled) {
      curLine.visible = false
      curGeom.instanceCount = 0
      return
    }

    const activeSampleCount = buf.samples.length - buf.startIndex
    const segmentCount = activeSampleCount - 1
    if (segmentCount < 1) {
      curLine.visible = false
      curGeom.instanceCount = 0
      return
    }

    ensureSegmentCapacity(segmentCount, curGeom, positionsRef, segmentCapacityRef)
    writeSegments(buf, positionsRef.current)

    const instanceStart = curGeom.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
    instanceStart.data.needsUpdate = true
    curGeom.instanceCount = segmentCount
    curLine.visible = true
  })

  return <primitive object={line} position={[0, DRIVEN_PATH_LINE_LIFT, 0]} />
})

function ensureSegmentCapacity(
  segmentCount: number,
  geometry: LineSegmentsGeometry,
  positionsRef: MutableRefObject<Float32Array>,
  segmentCapacityRef: MutableRefObject<number>,
): void {
  if (segmentCount <= segmentCapacityRef.current) return

  let nextCapacity = segmentCapacityRef.current
  while (nextCapacity < segmentCount) nextCapacity *= 2

  const nextPositions = new Float32Array(nextCapacity * 6)
  nextPositions.set(positionsRef.current)
  positionsRef.current = nextPositions
  segmentCapacityRef.current = nextCapacity
  geometry.setPositions(nextPositions)
  setMaxInstanceCount(geometry, nextCapacity)
}

function writeSegments(buf: DrivenPathBuffer, positions: Float32Array): void {
  const { samples } = buf
  let dst = 0
  for (let i = buf.startIndex + 1; i < samples.length; i++) {
    const prev = samples[i - 1]
    const cur = samples[i]
    positions[dst++] = prev.x
    positions[dst++] = prev.y
    positions[dst++] = prev.z
    positions[dst++] = cur.x
    positions[dst++] = cur.y
    positions[dst++] = cur.z
  }
}

function setMaxInstanceCount(geometry: LineSegmentsGeometry, segmentCapacity: number): void {
  // Work around WebGLRenderer caching the instanced cap on first bind.
  ;(geometry as LineSegmentsGeometryWithInstanceCap)._maxInstanceCount = segmentCapacity
}
