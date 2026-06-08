import { useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid, Line } from '@react-three/drei'
import * as THREE from 'three'

import type { ConeData, TrackPoint } from './types'
import { ConeMesh } from './ConeMesh'
import { SectorOverlay } from './SectorOverlay'

export function ConeMapScene(props: {
  cones: ConeData[]
  track: TrackPoint[]
  showCones: boolean
  showTrack: boolean
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => boolean
  onUpdateTrack: (track: TrackPoint[]) => void
  showSectors?: boolean
  curvatureThreshold?: number
  showGrid?: boolean
  selectedSectorId?: number | null
  onSelectSector?: (id: number | null) => void
  editingSectorId?: number | null
  sectorBoundaries?: Record<number, { startIndex: number; endIndex: number }>
  onSectorBoundaryChange?: (sectorId: number, startIndex: number, endIndex: number) => void
  detectedSectors?: import('./detectSectors').Sector[]
}) {
  const {
    cones,
    track,
    showCones,
    showTrack,
    selectedId,
    onSelect,
    onMove,
    onUpdateTrack,
    showSectors,
    showGrid = true,
    selectedSectorId,
    onSelectSector,
    editingSectorId,
    sectorBoundaries,
    onSectorBoundaryChange,
    detectedSectors,
  } = props

  const [trackSelected, setTrackSelected] = useState(false)
  const [sectorStartIndex, setSectorStartIndex] = useState<number | null>(null)
  const [sectorEndIndex, setSectorEndIndex] = useState<number | null>(null)
  const draggingRef = useRef(false)
  const dragAnchorRef = useRef<THREE.Vector3 | null>(null)
  const sectorIndicesRef = useRef<number[] | null>(null)
  const sectorOriginalRef = useRef<TrackPoint[] | null>(null)
  const ignoreGroundClickRef = useRef(false)
  // Use a ref for dragging handle so it's always current in event callbacks
  const draggingHandleRef = useRef<'start' | 'end' | null>(null)
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null)

  const canEditTrack = showTrack && track.length >= 2
  const isTrackEditing = trackSelected && canEditTrack
  const isSectorReady = sectorStartIndex !== null && sectorEndIndex !== null
  const isSectorEditing = canEditTrack && (isSectorReady || sectorStartIndex !== null)

  const trackCurvePoints = useMemo(() => {
    if (!canEditTrack) return null
    const controls = track.map((point) => new THREE.Vector3(point.x, 0.02, point.y))
    const curve = new THREE.CatmullRomCurve3(controls, true, 'centripetal', 0.5)
    const resolution = Math.max(track.length * 8, 64)
    return curve.getPoints(resolution)
  }, [track, canEditTrack])

  const pickClosestTrackIndex = (x: number, z: number) => {
    let bestIndex = 0
    let bestDist = Number.POSITIVE_INFINITY
    track.forEach((point, index) => {
      const dx = point.x - x
      const dy = point.y - z
      const dist = dx * dx + dy * dy
      if (dist < bestDist) {
        bestDist = dist
        bestIndex = index
      }
    })
    return bestIndex
  }

  const pickClosestTrackIndexWrapped = (x: number, z: number, preferHigh: boolean) => {
    const normal = pickClosestTrackIndex(x, z)
    let bestIdx = normal
    let bestDist = (track[normal].x - x) ** 2 + (track[normal].y - z) ** 2

    if (preferHigh) {
      track.slice(Math.floor(track.length * 0.9)).forEach((pt, i) => {
        const idx = Math.floor(track.length * 0.9) + i
        const d = (pt.x - x) ** 2 + (pt.y - z) ** 2
        if (d < bestDist) {
          bestDist = d
          bestIdx = idx
        }
      })
    } else {
      track.slice(0, Math.floor(track.length * 0.1)).forEach((pt, i) => {
        const d = (pt.x - x) ** 2 + (pt.y - z) ** 2
        if (d < bestDist) {
          bestDist = d
          bestIdx = i
        }
      })
    }
    return bestIdx
  }

  const getSectorIndices = (start: number, end: number, length: number) => {
    if (length <= 0) return []
    const forward: number[] = []
    let i = start
    forward.push(i)
    while (i !== end && forward.length <= length) {
      i = (i + 1) % length
      forward.push(i)
    }
    const backward: number[] = []
    i = start
    backward.push(i)
    while (i !== end && backward.length <= length) {
      i = (i - 1 + length) % length
      backward.push(i)
    }
    return backward.length < forward.length ? backward : forward
  }

  const bendSectorBy = (dx: number, dy: number) => {
    if (!isSectorReady || !sectorIndicesRef.current || !sectorOriginalRef.current) return
    const indices = sectorIndicesRef.current
    const original = sectorOriginalRef.current
    const count = indices.length
    if (count < 2) return
    const next = track.map((point) => ({ ...point }))
    indices.forEach((index, localIndex) => {
      const t = localIndex / (count - 1)
      const weight = Math.sin(Math.PI * t)
      next[index].x = original[index].x + dx * weight
      next[index].y = original[index].y + dy * weight
    })
    const smoothed = next.map((point) => ({ ...point }))
    for (let localIndex = 1; localIndex < count - 1; localIndex += 1) {
      const prevIndex = indices[localIndex - 1]
      const currIndex = indices[localIndex]
      const nextIndex = indices[localIndex + 1]
      const avgX = (next[prevIndex].x + next[nextIndex].x) / 2
      const avgY = (next[prevIndex].y + next[nextIndex].y) / 2
      smoothed[currIndex].x = (next[currIndex].x + avgX) / 2
      smoothed[currIndex].y = (next[currIndex].y + avgY) / 2
    }
    onUpdateTrack(smoothed)
  }

  const clearSectorSelection = () => {
    setSectorStartIndex(null)
    setSectorEndIndex(null)
    setTrackSelected(false)
    draggingRef.current = false
    dragAnchorRef.current = null
    sectorIndicesRef.current = null
    sectorOriginalRef.current = null
  }

  const endDrag = () => {
    draggingHandleRef.current = null
    setDraggingHandle(null)
    draggingRef.current = false
    dragAnchorRef.current = null
    sectorIndicesRef.current = null
    sectorOriginalRef.current = null
  }

  const handleGroundPointerMove = (x: number, z: number) => {
    const handle = draggingHandleRef.current
    if (handle && editingSectorId != null) {
      const boundaries = sectorBoundaries?.[editingSectorId]
      if (boundaries) {
        const allSectors = detectedSectors ?? []
        const isFirstSector = allSectors[0]?.id === editingSectorId
        const isLastSector = allSectors[allSectors.length - 1]?.id === editingSectorId

        if (handle === 'start') {
          const idx = isFirstSector
            ? pickClosestTrackIndexWrapped(x, z, true)
            : pickClosestTrackIndex(x, z)
          onSectorBoundaryChange?.(editingSectorId, idx, boundaries.endIndex)
        } else {
          const idx = isLastSector
            ? pickClosestTrackIndexWrapped(x, z, false)
            : pickClosestTrackIndex(x, z)
          onSectorBoundaryChange?.(editingSectorId, boundaries.startIndex, idx)
        }
      }
    }
  }

  return (
    <Canvas
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      camera={{ position: [0, 8, 8], fov: 45, near: 0.01, far: 1000 }}
      onPointerMissed={() => {
        clearSectorSelection()
        onSelect(null)
      }}
      onPointerUp={endDrag}
      onCreated={({ gl }) => {
        gl.setClearColor('#0b0e14')
      }}
    >
      <ambientLight intensity={0.7} />
      <directionalLight intensity={0.8} position={[5, 10, 5]} />

      {showGrid && (
        <Grid
          args={[300, 300]}
          sectionSize={5}
          sectionThickness={1}
          cellSize={0.5}
          cellThickness={1.5}
          fadeDistance={200}
          fadeStrength={1}
          cellColor={'#1d3a2a'}
          sectionColor={'#2f7a4f'}
        />
      )}

      {trackCurvePoints && (
        <Line
          points={trackCurvePoints}
          color="#e6f2e6"
          lineWidth={isTrackEditing ? 6 : 4}
          transparent={true}
          opacity={isTrackEditing ? 1 : 0.95}
          onPointerEnter={() => {
            document.body.style.cursor = 'pointer'
          }}
          onPointerLeave={() => {
            document.body.style.cursor = 'default'
          }}
          onPointerDown={(ev) => {
            ev.stopPropagation()
            if (!canEditTrack) return
            ignoreGroundClickRef.current = true
            onSelect(null)
            const idx = pickClosestTrackIndex(ev.point.x, ev.point.z)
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
            const indices = getSectorIndices(sectorStartIndex, sectorEndIndex, track.length)
            if (indices.length < 2) return
            draggingRef.current = true
            dragAnchorRef.current = ev.point.clone()
            sectorIndicesRef.current = indices
            sectorOriginalRef.current = track.map((point) => ({ ...point }))
          }}
        />
      )}

      {sectorStartIndex !== null && (
        <mesh position={[track[sectorStartIndex].x, 0.05, track[sectorStartIndex].y]}>
          <sphereGeometry args={[0.2, 24, 24]} />
          <meshStandardMaterial color="red" />
        </mesh>
      )}

      {sectorEndIndex !== null && (
        <mesh position={[track[sectorEndIndex].x, 0.05, track[sectorEndIndex].y]}>
          <sphereGeometry args={[0.2, 24, 24]} />
          <meshStandardMaterial color="red" />
        </mesh>
      )}

      {/* Invisible ground plane — handles all pointer move events */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={(ev) => {
          if (ignoreGroundClickRef.current) {
            ignoreGroundClickRef.current = false
            return
          }
          if (isSectorEditing) {
            ev.stopPropagation()
            clearSectorSelection()
            return
          }
          if (!showCones) return
          if (selectedId) {
            const p = ev.point
            const moved = onMove(selectedId, p.x, p.z)
            if (!moved) onSelect(null)
          } else {
            onSelect(null)
          }
        }}
        onPointerMove={(ev) => {
          // Handle boundary dragging — always checked first
          handleGroundPointerMove(ev.point.x, ev.point.z)

          // Existing sector bend logic
          if (!isSectorReady || !draggingRef.current) return
          ev.stopPropagation()
          const p = ev.point
          if (!dragAnchorRef.current) {
            dragAnchorRef.current = p.clone()
            return
          }
          const dx = p.x - dragAnchorRef.current.x
          const dy = p.z - dragAnchorRef.current.z
          if (dx === 0 && dy === 0) return
          bendSectorBy(dx, dy)
        }}
        onPointerUp={endDrag}
      >
        <planeGeometry args={[300, 300]} />
        <meshStandardMaterial transparent={true} opacity={0} />
      </mesh>

      {showCones &&
        cones.map((cone) => (
          <group
            key={cone.id}
            position={[cone.x, 0, cone.y]}
            onPointerEnter={() => {
              document.body.style.cursor = 'pointer'
            }}
            onPointerLeave={() => {
              document.body.style.cursor = 'default'
            }}
            onClick={(ev) => {
              ev.stopPropagation()
              clearSectorSelection()
              onSelect(cone.id)
            }}
          >
            <ConeMesh cone={cone} selected={cone.id === selectedId} scale={0.6} />
          </group>
        ))}

      <OrbitControls
        makeDefault
        enableRotate={!isSectorEditing && !draggingHandle}
        enablePan={!isSectorEditing && !draggingHandle}
        enableZoom={true}
        enableDamping
        dampingFactor={0.1}
        rotateSpeed={0.7}
        zoomSpeed={0.8}
        panSpeed={0.8}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.ROTATE }}
      />

      <SectorOverlay
        sectors={detectedSectors}
        track={track}
        visible={showSectors}
        selectedSectorId={selectedSectorId}
        onSelectSector={(id) => {
          ignoreGroundClickRef.current = true
          onSelectSector?.(id)
        }}
      />

      {editingSectorId != null &&
        (() => {
          const boundaries = sectorBoundaries?.[editingSectorId]
          if (!boundaries || track.length === 0) return null
          const startPt = track[boundaries.startIndex]
          const endPt = track[boundaries.endIndex]
          return (
            <group>
              {/* Start handle — cyan */}
              <mesh
                position={[startPt.x, 0.3, startPt.y]}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  ignoreGroundClickRef.current = true
                  draggingHandleRef.current = 'start'
                  setDraggingHandle('start')
                }}
                onPointerUp={endDrag}
                onPointerEnter={() => {
                  document.body.style.cursor = 'grab'
                }}
                onPointerLeave={() => {
                  document.body.style.cursor = 'default'
                }}
              >
                <sphereGeometry args={[0.4, 24, 24]} />
                <meshStandardMaterial color="#00ffcc" emissive="#00ffcc" emissiveIntensity={0.5} />
              </mesh>
              {/* End handle — magenta */}
              <mesh
                position={[endPt.x, 0.3, endPt.y]}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  ignoreGroundClickRef.current = true
                  draggingHandleRef.current = 'end'
                  setDraggingHandle('end')
                }}
                onPointerUp={endDrag}
                onPointerEnter={() => {
                  document.body.style.cursor = 'grab'
                }}
                onPointerLeave={() => {
                  document.body.style.cursor = 'default'
                }}
              >
                <sphereGeometry args={[0.4, 24, 24]} />
                <meshStandardMaterial color="#ff00cc" emissive="#ff00cc" emissiveIntensity={0.5} />
              </mesh>
            </group>
          )
        })()}
    </Canvas>
  )
}
