import { useEffect, useRef, useState } from 'react'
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

export function useZenohCones(session: Session | null, fetchToken = 0) {
  const { contract } = useZenohSession()
  const [cones, setCones] = useState<ConeData[]>([])
  const [track, setTrack] = useState<TrackPoint[]>([])
  const trackSubRef = useRef<Awaited<ReturnType<Session['declareSubscriber']>> | undefined>(
    undefined,
  )
  // Capture only the first sample to avoid feeding live updates into the editor
  // and preventing React Router navigation transitions from completing.
  const capturedRef = useRef(false)

  useEffect(() => {
    if (!session || !contract) return

    const trackMeta = contract.interfaces.topics[TRACK_TOPIC]

    if (!trackMeta) {
      console.warn('[useZenohCones] track topic not in contract:', TRACK_TOPIC)
      return
    }

    capturedRef.current = false

    session
      .declareSubscriber(trackMeta.zenohKeyExpr, {
        handler: (sample: Sample) => {
          if (capturedRef.current) return
          try {
            const msg = trackReader.readMessage(sample.payload().toBytes()) as TrackMessage

            const nextCones = normalizeTrackCones(msg)

            const centerline = msg.centerline ?? []
            const points: TrackPoint[] = centerline.flatMap((p) => {
              if (typeof p?.x !== 'number' || typeof p?.y !== 'number') return []
              return [{ x: p.x, y: p.y, z: p.z ?? 0 }]
            })

            // Skip empty samples; wait for actual track data.
            if (nextCones.length === 0 && points.length === 0) return

            capturedRef.current = true
            setCones(nextCones)
            if (points.length > 0) setTrack(points)

            // Snapshot captured; drop subscription.
            void trackSubRef.current?.undeclare().catch(() => {})
            trackSubRef.current = undefined
          } catch (err) {
            console.error('[useZenohCones] Failed to decode Track', err)
          }
        },
      })
      .then((s) => {
        // First sample may have arrived before declaration resolved.
        if (capturedRef.current) {
          void s.undeclare().catch(() => {})
          return
        }
        trackSubRef.current = s
      })
      .catch((err) => console.error('[useZenohCones] Failed to subscribe to track', err))

    return () => {
      void trackSubRef.current?.undeclare().catch(() => {})
      trackSubRef.current = undefined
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
