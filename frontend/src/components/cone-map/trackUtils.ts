import type { TrackPoint } from './types'

export function arcLengthM(track: TrackPoint[], from: number, to: number): number {
  let len = 0
  const end = Math.min(to, track.length - 1)
  for (let i = from; i < end; i++) {
    const dx = track[i + 1].x - track[i].x
    const dy = track[i + 1].y - track[i].y
    len += Math.sqrt(dx * dx + dy * dy)
  }
  return len
}
