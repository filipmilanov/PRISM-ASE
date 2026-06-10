export type ConeColor = 0 | 1 | 2 | 3 | 4

export type ConeData = {
  id: string
  x: number
  y: number
  z?: number
  color: ConeColor
  source: 'live' | 'manual'
}

export type TrackPoint = {
  x: number
  y: number
  z?: number
}
