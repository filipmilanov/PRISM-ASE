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

export function useZenohCones(session: Session | null) {
  const { contract } = useZenohSession()
  const [cones, setCones] = useState<ConeData[]>([])
  const [track, setTrack] = useState<TrackPoint[]>([])
  const trackSubRef = useRef<Awaited<ReturnType<Session['declareSubscriber']>> | undefined>(undefined)

  useEffect(() => {
    if (!session || !contract) return

    const trackMeta = contract.interfaces.topics[TRACK_TOPIC]

    if (!trackMeta) {
      console.warn('[useZenohCones] track topic not in contract:', TRACK_TOPIC)
      return
    }

    session
        .declareSubscriber(trackMeta.zenohKeyExpr, {
          handler: (sample: Sample) => {
            try {
              const msg = trackReader.readMessage(sample.payload().toBytes()) as TrackMessage

              // Cones
              setCones(normalizeTrackCones(msg))

              // Centerline from the same message
              const centerline = msg.centerline ?? []
              const points: TrackPoint[] = centerline.flatMap((p) => {
                if (typeof p?.x !== 'number' || typeof p?.y !== 'number') return []
                return [{ x: p.x, y: p.y, z: p.z ?? 0 }]
              })
              if (points.length > 0) setTrack(points)
            } catch (err) {
              console.error('[useZenohCones] Failed to decode Track', err)
            }
          },
        })
        .then((s) => {
          trackSubRef.current = s
        })
        .catch((err) => console.error('[useZenohCones] Failed to subscribe to track', err))

    return () => {
      trackSubRef.current?.undeclare()
      trackSubRef.current = undefined
    }
  }, [session, contract])

  return { cones, track }
}

function normalizeTrackCones(msg: TrackMessage): ConeData[] {
  const track = Array.isArray(msg.track) ? msg.track : []

  return track.flatMap((cone, i) => {
    const pos = cone.pose?.position
    if (typeof pos?.x !== 'number' || typeof pos?.y !== 'number') return []

    return [{
      id: `sensor:${i}`,
      x: pos.x,
      y: pos.y,
      z: pos.z ?? 0,
      color: (typeof cone.color === 'number' ? cone.color : 0) as ConeColor,
      source: 'live',
    }]
  })
}