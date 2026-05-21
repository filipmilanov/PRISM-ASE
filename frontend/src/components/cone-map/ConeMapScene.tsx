import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Grid } from '@react-three/drei'
import * as THREE from 'three'

import type { ConeData, TrackPoint } from './types'
import { ConeMesh } from './ConeMesh'

export function ConeMapScene(props: {
  cones: ConeData[]
  track: TrackPoint[]
  showCones: boolean
  showTrack: boolean
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => void
  onAddAt: (x: number, y: number) => void
}) {
  const { cones, track, showCones, showTrack, selectedId, onSelect, onMove, onAddAt } = props

  const trackPositions = useMemo(() => {
    if (!showTrack || track.length < 2) return null
    const positions = new Float32Array(track.length * 3)
    track.forEach((point, i) => {
      const offset = i * 3
      positions[offset] = point.x
      positions[offset + 1] = 0.02
      positions[offset + 2] = point.y
    })
    return positions
  }, [track, showTrack])

  return (
    <Canvas
      style={{ width: '100%', height: '100%', touchAction: 'none' }}
      camera={{ position: [0, 8, 8], fov: 45, near: 0.01, far: 1000 }}
      onPointerMissed={() => onSelect(null)}
      onCreated={({ gl }) => {
        gl.setClearColor('#0b0e14')
      }}
    >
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

      {trackPositions && (
        <line>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[trackPositions, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#4caf50" />
        </line>
      )}

      {/* Invisible ground plane for adding/moving cones */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onDoubleClick={(ev) => {
          ev.stopPropagation()
          const p = ev.point
          onAddAt(p.x, p.z)
        }}
        onClick={(ev) => {
          if (!selectedId) return
          ev.stopPropagation()
          const p = ev.point
          onMove(selectedId, p.x, p.z)
        }}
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
            onPointerDown={(ev) => {
              ev.stopPropagation()
              onSelect(cone.id)
            }}
          >
            <ConeMesh cone={cone} selected={cone.id === selectedId} scale={0.6} />
          </group>
        ))}

      <OrbitControls
        makeDefault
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
