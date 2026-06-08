import { useMemo, useState } from 'react'
import * as THREE from 'three'
import { detectSectors } from './detectSectors'
import type { TrackPoint, DetectSectorsOptions, Sector } from './detectSectors'
import { arcLengthM } from './trackUtils'

const SECTOR_COLORS: Record<string, string> = {
  straight: '#22c55e',
  corner: '#f59e0b',
  hairpin: '#ef4444',
}

const SECTOR_LABELS: Record<string, string> = {
  straight: 'Straight',
  corner: 'Corner',
  hairpin: 'Hairpin',
}

const RIBBON_WIDTH = 3.0
const RIBBON_Y = 0.01

function toV3(p: TrackPoint): THREE.Vector3 {
  return new THREE.Vector3(p.x, RIBBON_Y, p.y)
}

function buildRibbonGeometry(points: THREE.Vector3[]): THREE.BufferGeometry {
  const n = points.length
  const positions: number[] = []
  const indices: number[] = []

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(i - 1, 0)]
    const next = points[Math.min(i + 1, n - 1)]
    const tx = next.x - prev.x
    const tz = next.z - prev.z
    const len = Math.sqrt(tx * tx + tz * tz) || 1
    const px = -tz / len
    const pz = tx / len
    const hw = RIBBON_WIDTH / 2
    positions.push(points[i].x + px * hw, RIBBON_Y, points[i].z + pz * hw)
    positions.push(points[i].x - px * hw, RIBBON_Y, points[i].z - pz * hw)
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 2,
      b = i * 2 + 1,
      c = i * 2 + 2,
      d = i * 2 + 3
    indices.push(a, b, c, b, d, c)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return geo
}

function midPoint(sector: Sector, track: TrackPoint[]): THREE.Vector3 {
  let mid: number
  if (sector.startIndex <= sector.endIndex) {
    mid = Math.floor((sector.startIndex + sector.endIndex) / 2)
  } else {
    // Wrap-around
    const len = (track.length - sector.startIndex) + sector.endIndex
    const halfLen = Math.floor(len / 2)
    mid = (sector.startIndex + halfLen) % track.length
  }
  return toV3(track[Math.min(mid, track.length - 1)])
}

// ─── Label ────────────────────────────────────────────────────────────────────

interface LabelProps {
  position: THREE.Vector3
  text: string
  color: string
  selected: boolean
}

function SectorLabel({ position, text, color, selected }: LabelProps) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, 256, 64)
    ctx.fillStyle = selected ? 'rgba(255,255,255,0.95)' : 'rgba(10,10,20,0.8)'
    ctx.beginPath()
    ctx.roundRect(4, 4, 248, 56, 12)
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(4, 4, 8, 56, [12, 0, 0, 12])
    ctx.fill()
    ctx.fillStyle = selected ? '#111' : '#ffffff'
    ctx.font = 'bold 26px monospace'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 20, 32)
    const tex = new THREE.CanvasTexture(canvas)
    tex.needsUpdate = true
    return tex
  }, [text, color, selected])

  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
    [texture],
  )

  const scale = selected ? 4.5 : 3.5
  return (
    <sprite
      position={[position.x, position.y + 1.5, position.z]}
      scale={[scale, scale * 0.25, 1]}
      material={mat}
    />
  )
}

// ─── Ribbon ───────────────────────────────────────────────────────────────────

interface RibbonProps {
  sector: Sector
  track: TrackPoint[]
  isSelected: boolean
  isHovered: boolean
  onClick: () => void
  onHover: (on: boolean) => void
}

function SectorRibbon({ sector, track, isSelected, isHovered, onClick, onHover }: RibbonProps) {
  const geo = useMemo(() => {
    let rawPts: THREE.Vector3[]
    if (sector.startIndex <= sector.endIndex) {
      // Normal case
      const start = Math.max(0, sector.startIndex)
      const end = Math.min(sector.endIndex + 1, track.length)
      rawPts = track.slice(start, end).map(toV3)
    } else {
      // Wrap-around: startIndex > endIndex
      rawPts = [
        ...track.slice(sector.startIndex).map(toV3),
        ...track.slice(0, sector.endIndex + 1).map(toV3),
      ]
    }
    if (rawPts.length < 2) return new THREE.BufferGeometry()
    const curve = new THREE.CatmullRomCurve3(rawPts, false, 'catmullrom', 0.5)
    const pts = curve.getPoints(Math.max(rawPts.length * 4, 40))
    return buildRibbonGeometry(pts)
  }, [track, sector.startIndex, sector.endIndex])

  const color = isSelected ? '#ffffff' : (SECTOR_COLORS[sector.type] ?? '#ffffff')
  const opacity = isSelected ? 0.85 : isHovered ? 0.65 : 0.4

  return (
    <mesh
      geometry={geo}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      onPointerEnter={() => {
        document.body.style.cursor = 'pointer'
        onHover(true)
      }}
      onPointerLeave={() => {
        document.body.style.cursor = 'default'
        onHover(false)
      }}
    >
      <meshBasicMaterial
        color={color}
        transparent
        opacity={opacity}
        side={THREE.DoubleSide}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  )
}

// ─── Main overlay ─────────────────────────────────────────────────────────────

interface SectorOverlayProps {
  track: TrackPoint[] | null | undefined
  visible?: boolean
  options?: DetectSectorsOptions
  selectedSectorId?: number | null
  onSelectSector?: (id: number | null) => void
  // Pre-computed sectors with overrides already applied — if provided, skips detectSectors
  sectors?: Sector[]
}

export function SectorOverlay({
  track,
  visible = true,
  options,
  selectedSectorId,
  onSelectSector,
  sectors: sectorsProp,
}: SectorOverlayProps) {
  const [hoveredId, setHoveredId] = useState<number | null>(null)

  const autoSectors = useMemo<Sector[]>(() => {
    if (sectorsProp) return sectorsProp
    if (!track || track.length < 3) return []
    return detectSectors(track, options)
  }, [track, options, sectorsProp])

  const sectors = sectorsProp ?? autoSectors

  if (!visible || !track) return null

  return (
    <group name="sector-overlay">
      {sectors.map((s) => (
        <SectorRibbon
          key={`${s.id}-${s.startIndex}-${s.endIndex}`}
          sector={s}
          track={track}
          isSelected={s.id === selectedSectorId}
          isHovered={s.id === hoveredId}
          onClick={() => onSelectSector?.(s.id === selectedSectorId ? null : s.id)}
          onHover={(on) => setHoveredId(on ? s.id : null)}
        />
      ))}
      {sectors.map((s) => {
        const pos = midPoint(s, track)
        return (
          <SectorLabel
            key={`label-${s.id}-${s.startIndex}-${s.endIndex}`}
            position={pos}
            text={`S${s.id} ${s.type === 'straight' ? '↑' : s.type === 'hairpin' ? '↺' : '↻'}`}
            color={SECTOR_COLORS[s.type] ?? '#fff'}
            selected={s.id === selectedSectorId}
          />
        )
      })}
    </group>
  )
}

// ─── Info panel ───────────────────────────────────────────────────────────────

interface SectorInfoPanelProps {
  sectors: Sector[]
  track: TrackPoint[]
  selectedSectorId: number | null
  onClose: () => void
  onEdit?: () => void
  isEditing?: boolean
}

export function SectorInfoPanel({
  sectors,
  track,
  selectedSectorId,
  onClose,
  onEdit,
  isEditing,
}: SectorInfoPanelProps) {
  const sector = sectors.find((s) => s.id === selectedSectorId)
  if (!sector) return null

  const length = arcLengthM(track, sector.startIndex, sector.endIndex)
  const color = SECTOR_COLORS[sector.type] ?? '#fff'
  const label = SECTOR_LABELS[sector.type] ?? sector.type
  const icon = sector.type === 'straight' ? '↑' : sector.type === 'hairpin' ? '↺' : '↻'

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 16,
        left: 16,
        zIndex: 10,
        background: 'rgba(10,12,20,0.92)',
        border: `2px solid ${color}`,
        borderRadius: 12,
        padding: '12px 18px',
        minWidth: 180,
        color: '#fff',
        fontFamily: 'monospace',
        backdropFilter: 'blur(8px)',
        boxShadow: `0 0 20px ${color}44`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 700, color }}>
          {icon} Sector {sector.id}
        </span>
        <button
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            color: '#888',
            cursor: 'pointer',
            fontSize: 16,
            padding: 0,
          }}
        >
          ✕
        </button>
      </div>
      <div style={{ fontSize: 13, color: '#aaa', marginBottom: 4 }}>Type</div>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10, color }}>{label}</div>
      <div style={{ fontSize: 13, color: '#aaa', marginBottom: 4 }}>Length</div>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>{length.toFixed(1)} m</div>
      <div style={{ fontSize: 13, color: '#aaa', marginBottom: 4 }}>Avg curvature</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{sector.avgCurvature.toFixed(4)} /m</div>
      <button
        onClick={onEdit}
        style={{
          marginTop: 12,
          width: '100%',
          background: isEditing ? color : 'transparent',
          border: `1px solid ${color}`,
          borderRadius: 6,
          color: isEditing ? '#000' : color,
          cursor: 'pointer',
          padding: '6px 0',
          fontFamily: 'monospace',
          fontWeight: 700,
          fontSize: 13,
        }}
      >
        {isEditing ? 'Done' : 'Edit Sector'}
      </button>
    </div>
  )
}

export { type Sector }
