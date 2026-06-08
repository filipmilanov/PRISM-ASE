import type { TrackPoint } from './types'

export function arcLengthM(track: TrackPoint[], from: number, to: number): number {
  if (from <= to) {
    let len = 0
    const end = Math.min(to, track.length - 1)
    for (let i = from; i < end; i++) {
      const dx = track[i + 1].x - track[i].x
      const dy = track[i + 1].y - track[i].y
      len += Math.sqrt(dx * dx + dy * dy)
    }
    return len
  } else {
    // Wrap-around
    return arcLengthM(track, from, track.length - 1) + arcLengthM(track, 0, to)
  }
}
