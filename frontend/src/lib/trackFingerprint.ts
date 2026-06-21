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
