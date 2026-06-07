/**
 * SectorOverlay.tsx
 *
 * Renders a flat ribbon along each sector of the track centerline.
 * Straights are shown in blue, corners in orange.
 * The ribbon is wider than the track line and sits flush on the ground.
 */

import { useMemo } from 'react'
import * as THREE from 'three'
import { detectSectors } from './detectSectors'
import type { TrackPoint, DetectSectorsOptions, Sector } from './detectSectors'

const SECTOR_COLORS: Record<string, string> = {
  straight: '#22c55e',  // green
  corner:   '#f59e0b',  // amber
  hairpin:  '#ef4444',  // red
}

const RIBBON_WIDTH = 3.0
const RIBBON_Y     = 0.01

function toV3(p: TrackPoint): THREE.Vector3 {
  return new THREE.Vector3(p.x, RIBBON_Y, p.y)
}

function buildRibbon(points: THREE.Vector3[], color: string): THREE.Mesh {
  const n = points.length
  if (n < 2) return new THREE.Mesh()

  const positions: number[] = []
  const indices:   number[] = []

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(i - 1, 0)]
    const next = points[Math.min(i + 1, n - 1)]
    const tx = next.x - prev.x
    const tz = next.z - prev.z
    const len = Math.sqrt(tx * tx + tz * tz) || 1
    const px = -tz / len
    const pz =  tx / len
    const hw = RIBBON_WIDTH / 2
    positions.push(points[i].x + px * hw, RIBBON_Y, points[i].z + pz * hw)
    positions.push(points[i].x - px * hw, RIBBON_Y, points[i].z - pz * hw)
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 2
    const b = i * 2 + 1
    const c = i * 2 + 2
    const d = i * 2 + 3
    indices.push(a, b, c)
    indices.push(b, d, c)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()

  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
  })

  return new THREE.Mesh(geo, mat)
}

function midPoint(sector: Sector, track: TrackPoint[]): THREE.Vector3 {
  const mid = Math.floor((sector.startIndex + sector.endIndex) / 2)
  return toV3(track[mid])
}

interface LabelProps { position: THREE.Vector3; text: string; color: string }

function SectorLabel({ position, text, color }: LabelProps) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, 256, 64)
    ctx.fillStyle = 'rgba(10,10,20,0.8)'
    ctx.beginPath()
    ctx.roundRect(4, 4, 248, 56, 12)
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(4, 4, 8, 56, [12, 0, 0, 12])
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 26px monospace'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 20, 32)
    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    return tex
  }, [text, color])

  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
    [texture],
  )

  return (
    <sprite position={[position.x, position.y + 1.5, position.z]} scale={[3.5, 0.875, 1]} material={mat} />
  )
}

interface SectorOverlayProps {
  track:    TrackPoint[] | null | undefined
  visible?: boolean
  options?: DetectSectorsOptions
}

export function SectorOverlay({ track, visible = true, options }: SectorOverlayProps) {
  const sectors = useMemo<Sector[]>(() => {
    if (!track || track.length < 3) return []
    return detectSectors(track, options)
  }, [track, options])

  const meshes = useMemo(() => {
    if (!track) return []
    return sectors.map((s) => {
      const rawPts = track.slice(s.startIndex, s.endIndex + 1).map(toV3)
      const curve = new THREE.CatmullRomCurve3(rawPts, false, "catmullrom", 0.5)
      const pts = rawPts.length >= 2 ? curve.getPoints(Math.max(rawPts.length * 4, 40)) : rawPts
      const color = SECTOR_COLORS[s.type] ?? '#ffffff'
      return { sector: s, mesh: buildRibbon(pts, color) }
    })
  }, [sectors, track])

  if (!visible || !track) return null

  return (
    <group name="sector-overlay">
      {meshes.map(({ sector, mesh }) => (
        <primitive key={sector.id} object={mesh} />
      ))}
      {sectors.map((s) => {
        const pos = midPoint(s, track)
        return (
          <SectorLabel
            key={`label-${s.id}`}
            position={pos}
            text={`S${s.id} ${s.type === 'straight' ? '↑' : s.type === 'hairpin' ? '↺' : '↻'}`}
            color={SECTOR_COLORS[s.type]}
          />
        )
      })}
    </group>
  )
}
