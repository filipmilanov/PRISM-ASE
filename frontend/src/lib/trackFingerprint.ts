import hash from '@emotion/hash'
import type { Vec3 } from '../zenoh/types'

const TRACK_FINGERPRINT_ALGORITHM = 'track-v2-murmur2'
const TRACK_FINGERPRINT_PRECISION_METERS = 0.001

export type TrackFingerprintCone = {
  x: number
  y: number
  color: number
}

export function createTrackFingerprint(centerline: Vec3[], cones: TrackFingerprintCone[]): string {
  return `${TRACK_FINGERPRINT_ALGORITHM}:${hash(canonicalizeTrack(centerline, cones))}`
}

export function createTrackJsonFingerprint(trackJson: string): string | null {
  try {
    const parsed = JSON.parse(trackJson) as {
      centerline?: unknown
      x?: unknown
      y?: unknown
      color?: unknown
    }
    if (!Array.isArray(parsed.centerline)) return null
    if (!Array.isArray(parsed.x) || !Array.isArray(parsed.y) || !Array.isArray(parsed.color)) {
      return null
    }

    const centerline: Vec3[] = []
    for (const point of parsed.centerline) {
      if (
        !Array.isArray(point) ||
        point.length < 2 ||
        typeof point[0] !== 'number' ||
        typeof point[1] !== 'number'
      ) {
        return null
      }
      centerline.push({ x: point[0], y: point[1], z: 0 })
    }

    const cones = parseTrackJsonCones(parsed.x, parsed.y, parsed.color)
    return centerline.length > 0 && cones.length > 0
      ? createTrackFingerprint(centerline, cones)
      : null
  } catch {
    return null
  }
}

function canonicalizeTrack(centerline: Vec3[], cones: TrackFingerprintCone[]): string {
  const parts = [TRACK_FINGERPRINT_ALGORITHM, 'centerline', String(centerline.length)]
  for (const point of centerline) {
    parts.push(
      quantizeCoordinate(point.x),
      quantizeCoordinate(point.y),
      quantizeCoordinate(point.z),
    )
  }
  parts.push('cones', String(cones.length))
  for (const cone of cones) {
    parts.push(
      quantizeCoordinate(cone.x),
      quantizeCoordinate(cone.y),
      String(Math.trunc(cone.color)),
    )
  }
  return parts.join('|')
}

function quantizeCoordinate(value: number): string {
  if (!Number.isFinite(value)) return 'NaN'
  return String(Math.round(value / TRACK_FINGERPRINT_PRECISION_METERS))
}

function parseTrackJsonCones(
  xValues: unknown[],
  yValues: unknown[],
  colorValues: unknown[],
): TrackFingerprintCone[] {
  if (xValues.length !== yValues.length || xValues.length !== colorValues.length) return []

  const cones: TrackFingerprintCone[] = []
  for (let i = 0; i < xValues.length; i++) {
    const x = xValues[i]
    const y = yValues[i]
    const color = colorValues[i]
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof color !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(color)
    ) {
      return []
    }
    cones.push({ x, y, color })
  }
  return cones
}
