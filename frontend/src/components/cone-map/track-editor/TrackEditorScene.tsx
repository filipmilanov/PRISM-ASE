import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Grid, Line } from '@react-three/drei'
import * as THREE from 'three'

import type { ConeData, TrackPoint } from '../types'
import { ConeMesh } from '../ConeMesh'
import { CONE_RENDER_SCALE } from '../ConeModels'
import styles from './TrackEditorScene.module.css'

type OrbitControlsLike = { target: THREE.Vector3; update: () => void }

type SceneFraming = { center: THREE.Vector3; radius: number }

function CameraFitter({ framing }: { framing: SceneFraming | null }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls) as OrbitControlsLike | null
  const fittedRef = useRef(false)

  useEffect(() => {
    if (fittedRef.current || !controls || !framing) return

    const { center, radius } = framing
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180
    const distance = Math.max(radius / Math.tan(fov / 2), 5) * 0.6

    camera.position.set(center.x, center.y + distance, center.z + distance)
    controls.target.copy(center)
    controls.update()

    fittedRef.current = true
  }, [framing, camera, controls])

  return null
}

export function TrackEditorScene(props: {
  cones: ConeData[]
  track: TrackPoint[]
  showCones: boolean
  showTrack: boolean
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => boolean
  onUpdateTrack: (track: TrackPoint[]) => void
}) {
  const { cones, track, showCones, showTrack, selectedId, onSelect, onMove, onUpdateTrack } = props

  const [trackSelected, setTrackSelected] = useState(false)
  const [sectorStartIndex, setSectorStartIndex] = useState<number | null>(null)
  const [sectorEndIndex, setSectorEndIndex] = useState<number | null>(null)
  const draggingRef = useRef(false)
  const dragAnchorRef = useRef<THREE.Vector3 | null>(null)
  const sectorIndicesRef = useRef<number[] | null>(null)
  const sectorOriginalRef = useRef<TrackPoint[] | null>(null)
  const ignoreGroundClickRef = useRef(false)

  const canEditTrack = showTrack && track.length >= 2
  const isTrackEditing = trackSelected && canEditTrack
  const framing = useMemo<SceneFraming | null>(() => {
    let minX = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let minZ = Number.POSITIVE_INFINITY
    let maxZ = Number.NEGATIVE_INFINITY
    const add = (x: number, z: number) => {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    for (const c of cones) add(c.x, -c.y)
    for (const p of track) add(p.x, -p.y)
    if (!Number.isFinite(minX)) return null
    const center = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
    const radius = Math.max(maxX - minX, maxZ - minZ) / 2 || 1
    return { center, radius }
  }, [cones, track])

  const minDistance = framing ? Math.max(framing.radius * 0.3, 2) : 2
  const maxDistance = framing ? Math.max(framing.radius * 3, 20) : 500

  const isSectorReady = sectorStartIndex !== null && sectorEndIndex !== null
  const isSectorEditing = canEditTrack && (isSectorReady || sectorStartIndex !== null)

  const trackCurvePoints = useMemo(() => {
    if (!canEditTrack) return null
    const controls = track.map((point) => new THREE.Vector3(point.x, 0.02, -point.y))
    const curve = new THREE.CatmullRomCurve3(controls, true, 'centripetal', 0.5)
    const resolution = Math.max(track.length * 8, 64)
    return curve.getPoints(resolution)
  }, [track, canEditTrack])

  const pickClosestTrackIndex = (x: number, y: number) => {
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
    draggingRef.current = false
    dragAnchorRef.current = null
    sectorIndicesRef.current = null
    sectorOriginalRef.current = null
  }

  return (
    <Canvas
      className={styles.canvas}
      camera={{ position: [0, 50, 50], fov: 45, near: 0.1, far: 1000 }}
      onPointerMissed={() => {
        clearSectorSelection()
        onSelect(null)
      }}
      onPointerUp={endDrag}
      onCreated={({ gl }) => {
        gl.setClearColor('#0b0e14')
      }}
    >
      <CameraFitter framing={framing} />

      <ambientLight intensity={0.7} />
      <directionalLight intensity={0.8} position={[5, 10, 5]} />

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

      {trackCurvePoints && (
        <Line
          points={trackCurvePoints}
          color="#e6f2e6"
          lineWidth={isTrackEditing ? 6 : 4}
          transparent={true}
          opacity={isTrackEditing ? 1 : 0.95}
          depthTest={false}
          depthWrite={false}
          renderOrder={10}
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
            const idx = pickClosestTrackIndex(ev.point.x, -ev.point.z)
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
        <mesh
          position={[track[sectorStartIndex].x, 0.05, -track[sectorStartIndex].y]}
          renderOrder={11}
        >
          <sphereGeometry args={[0.2, 24, 24]} />
          {/* Draw on top of the track line, which uses depthTest=false. */}
          <meshStandardMaterial color="red" transparent depthTest={false} depthWrite={false} />
        </mesh>
      )}

      {sectorEndIndex !== null && (
        <mesh position={[track[sectorEndIndex].x, 0.05, -track[sectorEndIndex].y]} renderOrder={11}>
          <sphereGeometry args={[0.2, 24, 24]} />
          {/* Draw on top of the track line, which uses depthTest=false. */}
          <meshStandardMaterial color="red" transparent depthTest={false} depthWrite={false} />
        </mesh>
      )}

      {/* Invisible ground plane for adding/moving cones */}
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
            const moved = onMove(selectedId, p.x, -p.z)
            if (!moved) onSelect(null)
          } else {
            onSelect(null)
          }
        }}
        onPointerMove={(ev) => {
          if (!isSectorReady || !draggingRef.current) return
          ev.stopPropagation()
          const p = ev.point
          if (!dragAnchorRef.current) {
            dragAnchorRef.current = p.clone()
            return
          }
          const dx = p.x - dragAnchorRef.current.x
          const dy = dragAnchorRef.current.z - p.z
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
            position={[cone.x, 0, -cone.y]}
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
            <ConeMesh cone={cone} selected={cone.id === selectedId} scale={CONE_RENDER_SCALE} />
          </group>
        ))}

      <OrbitControls
        makeDefault
        enableRotate={!isSectorEditing}
        enablePan={!isSectorEditing}
        enableZoom={true}
        minDistance={minDistance}
        maxDistance={maxDistance}
        enableDamping
        dampingFactor={0.1}
        rotateSpeed={0.7}
        zoomSpeed={0.8}
        panSpeed={0.8}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.ROTATE }}
      />
    </Canvas>
  )
}
