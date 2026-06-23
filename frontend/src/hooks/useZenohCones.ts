import { useEffect, useState } from 'react'
import type { Session, Sample } from '@eclipse-zenoh/zenoh-ts'
import type { ConeColor, ConeData, TrackPoint } from '../components/cone-map/types'
import { getReader } from '../zenoh/cdr'
import { useZenohSession } from '../context/useZenohSession'

const TRACK_TOPIC = '/fsds/prism/testing_only/track'

type TrackMessage = {
  track?: Array<{
    pose?: {
      position?: { x?: number; y?: number; z?: number }
      orientation?: { x?: number; y?: number; z?: number; w?: number }
    }
    color?: number
  }>
  centerline?: Array<{ x?: number; y?: number; z?: number }>
}

const trackReader = getReader('fs_msgs/Track')

type Subscriber = Awaited<ReturnType<Session['declareSubscriber']>>

export function useZenohCones(session: Session | null, fetchToken = 0) {
  const { contract } = useZenohSession()
  const [cones, setCones] = useState<ConeData[]>([])
  const [track, setTrack] = useState<TrackPoint[]>([])

  useEffect(() => {
    if (!session || !contract) return

    const trackMeta = contract.interfaces.topics[TRACK_TOPIC]

    if (!trackMeta) {
      console.warn('[useZenohCones] track topic not in contract:', TRACK_TOPIC)
      return
    }

    let cancelled = false
    let subscriber: Subscriber | undefined
    let received = false

    const stop = () => {
      subscriber?.undeclare()
      subscriber = undefined
    }

    session
      .declareSubscriber(trackMeta.zenohKeyExpr, {
        handler: (sample: Sample) => {
          if (received) return
          try {
            const msg = trackReader.readMessage(sample.payload().toBytes()) as TrackMessage

            // Cones
            const nextCones = normalizeTrackCones(msg)

            // Centerline from the same message
            const centerline = msg.centerline ?? []
            const points: TrackPoint[] = centerline.flatMap((p) => {
              if (typeof p?.x !== 'number' || typeof p?.y !== 'number') return []
              return [{ x: p.x, y: p.y, z: p.z ?? 0 }]
            })
            // Ignore empty heartbeat messages; wait for one that carries data.
            if (nextCones.length === 0 && points.length === 0) return

            setCones(nextCones)
            if (points.length > 0) setTrack(points)
            received = true
            stop()
          } catch (err) {
            console.error('[useZenohCones] Failed to decode Track', err)
          }
        },
      })
      .then((s) => {
        if (cancelled || received) {
          s.undeclare()
          return
        }
        subscriber = s
      })
      .catch((err) => console.error('[useZenohCones] Failed to subscribe to track', err))

    return () => {
      cancelled = true
      stop()
    }
  }, [session, contract, fetchToken])

  return { cones, track }
}

function fsMsgsColorToConeColor(value: unknown): ConeColor {
  switch (value) {
    case 0:
      return 2 // BLUE -> Prism blue
    case 1:
      return 1 // YELLOW -> Prism yellow
    case 2:
      return 4 // ORANGE_BIG -> Prism orange (big)
    case 3:
      return 3 // ORANGE_SMALL -> Prism orange (small)
    default:
      return 0 // UNKNOWN -> mini orange
  }
}

function normalizeTrackCones(msg: TrackMessage): ConeData[] {
  const track = Array.isArray(msg.track) ? msg.track : []

  return track.flatMap((cone, i) => {
    const pos = cone.pose?.position
    if (typeof pos?.x !== 'number' || typeof pos?.y !== 'number') return []

    return [
      {
        id: `sensor:${i}`,
        x: pos.x,
        y: pos.y,
        z: pos.z ?? 0,
        color: fsMsgsColorToConeColor(cone.color),
        source: 'live',
      },
    ]
  })
}
