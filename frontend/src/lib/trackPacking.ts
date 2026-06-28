/**
 * Packs a decoded fs_msgs/Track into flat typed arrays for zero-copy transfer
 * from the CDR worker (no structured clone) and allocation-free comparison on
 * the main thread.
 *
 * Normalize and fingerprint work happens in the worker. The main thread does
 * a cheap typed-array compare per message and unpacks only on change.
 *
 * Layout (cones, length = coneCount * CONE_STRIDE):
 *   [ px, py, pz,  ox, oy, oz, ow,  sx, sy, sz ]
 *     live position   live orientation   static startingPosition
 */
import type { ConeDatum } from '../components/three-d-visualization/ConeModels'
import type { Quat, Vec3 } from '../zenoh/types'
import { FS_CONE_COLOR_UNKNOWN } from '../constants'
import { createTrackFingerprint } from './trackFingerprint'

export const CONE_STRIDE = 10

export interface PackedTrack {
  coneCount: number
  /** coneCount * CONE_STRIDE floats; see layout above. */
  cones: Float32Array
  /** coneCount cone color enum values. */
  colors: Int32Array
  /** pointCount * 3 floats (x, y, z). */
  centerline: Float32Array
  /** Track-identity fingerprint (centerline + startingPosition + color), or null. */
  fingerprint: string | null
}

// Minimal shapes of the decoded fs_msgs/Track message (mirrors the foxglove output).
interface RawXYZ {
  x?: number
  y?: number
  z?: number
}
interface RawCone {
  pose?: { position?: RawXYZ; orientation?: { x?: number; y?: number; z?: number; w?: number } }
  starting_location?: RawXYZ
  color?: number
}
interface RawTrack {
  track?: RawCone[]
  centerline?: RawXYZ[]
}

/** Pack a decoded Track message on the worker side.
 *  Replaces normalizeTrackCones + extractCenterlinePoints + createTrackFingerprint. */
export function packTrackMessage(value: unknown): PackedTrack {
  const msg = value as RawTrack
  const rawCones = Array.isArray(msg.track) ? msg.track : []

  // First pass: keep only cones with a valid live position.
  const valid: RawCone[] = []
  for (const c of rawCones) {
    const pos = c?.pose?.position
    if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') valid.push(c)
  }

  const coneCount = valid.length
  const cones = new Float32Array(coneCount * CONE_STRIDE)
  const colors = new Int32Array(coneCount)
  const fpCones: { x: number; y: number; color: number }[] = []

  for (let i = 0; i < coneCount; i++) {
    const c = valid[i]
    const pos = c.pose!.position!
    const z = typeof pos.z === 'number' ? pos.z : 0

    const sp = c.starting_location
    const hasSp =
      sp && typeof sp.x === 'number' && typeof sp.y === 'number' && typeof sp.z === 'number'
    const sx = hasSp ? (sp.x as number) : (pos.x as number)
    const sy = hasSp ? (sp.y as number) : (pos.y as number)
    const sz = hasSp ? (sp.z as number) : z

    const ori = c.pose!.orientation
    const hasOri =
      ori &&
      typeof ori.x === 'number' &&
      typeof ori.y === 'number' &&
      typeof ori.z === 'number' &&
      typeof ori.w === 'number'
    const ox = hasOri ? (ori.x as number) : 0
    const oy = hasOri ? (ori.y as number) : 0
    const oz = hasOri ? (ori.z as number) : 0
    const ow = hasOri ? (ori.w as number) : 1

    const color = typeof c.color === 'number' ? c.color : FS_CONE_COLOR_UNKNOWN

    const o = i * CONE_STRIDE
    cones[o] = pos.x as number
    cones[o + 1] = pos.y as number
    cones[o + 2] = z
    cones[o + 3] = ox
    cones[o + 4] = oy
    cones[o + 5] = oz
    cones[o + 6] = ow
    cones[o + 7] = sx
    cones[o + 8] = sy
    cones[o + 9] = sz
    colors[i] = color
    fpCones.push({ x: sx, y: sy, color })
  }

  // Centerline.
  const rawCl = Array.isArray(msg.centerline) ? msg.centerline : []
  const clPoints: Vec3[] = []
  for (const p of rawCl) {
    if (typeof p.x === 'number' && typeof p.y === 'number' && typeof p.z === 'number') {
      clPoints.push({ x: p.x, y: p.y, z: p.z })
    }
  }
  const centerline = new Float32Array(clPoints.length * 3)
  for (let i = 0; i < clPoints.length; i++) {
    centerline[i * 3] = clPoints[i].x
    centerline[i * 3 + 1] = clPoints[i].y
    centerline[i * 3 + 2] = clPoints[i].z
  }

  const fingerprint =
    clPoints.length > 0 && coneCount > 0 ? createTrackFingerprint(clPoints, fpCones) : null

  return { coneCount, cones, colors, centerline, fingerprint }
}

/** The transferable buffers backing a PackedTrack, for postMessage's transfer list. */
export function packedTrackTransferables(p: PackedTrack): Transferable[] {
  return [p.cones.buffer, p.colors.buffer, p.centerline.buffer]
}

/** Reconstruct ConeDatum[] from packed arrays (main side; only on actual change). */
export function unpackTrackCones(p: PackedTrack): ConeDatum[] {
  const { cones, colors, coneCount } = p
  const out: ConeDatum[] = new Array(coneCount)
  for (let i = 0; i < coneCount; i++) {
    const o = i * CONE_STRIDE
    const position: Vec3 = { x: cones[o], y: cones[o + 1], z: cones[o + 2] }
    const orientation: Quat = { x: cones[o + 3], y: cones[o + 4], z: cones[o + 5], w: cones[o + 6] }
    const startingPosition: Vec3 = { x: cones[o + 7], y: cones[o + 8], z: cones[o + 9] }
    out[i] = { position, startingPosition, orientation, color: colors[i] }
  }
  return out
}

/** Reconstruct centerline Vec3[] from packed array (main side; only on actual change). */
export function unpackCenterline(p: PackedTrack): Vec3[] {
  const { centerline } = p
  const n = centerline.length / 3
  const out: Vec3[] = new Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = { x: centerline[i * 3], y: centerline[i * 3 + 1], z: centerline[i * 3 + 2] }
  }
  return out
}

/** Cheap render-dirty check over the packed cone arrays (live pose + startingPosition +
 *  color), without allocating ConeDatum objects. */
export function packedConesEqual(
  prev: { cones: Float32Array; colors: Int32Array } | null,
  next: PackedTrack,
): boolean {
  if (!prev) return false
  if (prev.colors.length !== next.coneCount) return false
  if (prev.cones.length !== next.cones.length) return false
  const a = prev.cones
  const b = next.cones
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  const ca = prev.colors
  const cb = next.colors
  for (let i = 0; i < ca.length; i++) if (ca[i] !== cb[i]) return false
  return true
}

export function float32ArrayEqual(a: Float32Array | null, b: Float32Array): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** Byte-equality of two payloads (used to skip decoding an unchanged Track buffer). */
export function bytesEqual(a: Uint8Array | null, b: Uint8Array): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
