import { useEffect, useMemo, useState } from 'react'
import type { Session, Sample } from '@eclipse-zenoh/zenoh-ts'
import type { ConeColor, ConeData, TrackPoint } from '../components/cone-map/types'
import { getReader } from '../lib/cdr'

type ConeArrayMsg = {
  header?: { frame_id?: string }
  cones?: Array<{
    pose?: { position?: { x?: number; y?: number; z?: number } }
    color?: number
    source?: number
    confidence?: number
  }>
}

type PathMsg = {
  header?: { frame_id?: string }
  poses?: Array<{
    pose?: { position?: { x?: number; y?: number; z?: number } }
  }>
}

export function useZenohCones(session: Session | null) {
  const [cones, setCones] = useState<ConeData[]>([])
  const [track, setTrack] = useState<TrackPoint[]>([])
  const coneReader = useMemo(() => getReader('prism_msgs/ConeArray'), [])
  const pathReader = useMemo(() => getReader('nav_msgs/Path'), [])

  useEffect(() => {
    if (!session) return

    const conesKeyExpr =
      '42/cones/prism_msgs::msg::dds_::ConeArray_/RIHS01_25959da822d74a91a7d4c8ad8178b599e2d0da93935893e14b184b1d26478537'

    const pathKeyExpr =
      '42/paths/global_path/nav_msgs::msg::dds_::Path_/RIHS01_1957a5bb3cee5da65c4e52e52b65a93df227efce4c20f8458b36e73066ca334b'

    let conesSub: Awaited<ReturnType<typeof session.declareSubscriber>> | undefined
    let pathSub: Awaited<ReturnType<typeof session.declareSubscriber>> | undefined

    session
      .declareSubscriber(conesKeyExpr, {
        handler: (sample: Sample) => {
          const raw = sample.payload().toBytes()

          try {
            const msg = coneReader.readMessage(raw) as ConeArrayMsg
            const decoded = decodeConeArrayMessage(msg)

            setCones(
              decoded.map((c) => ({
                ...c,
                x: c.x,
                y: c.y,
                z: c.z ?? 0,
              })),
            )
          } catch (err) {
            console.error('[useZenohCones] Failed to decode ConeArray', err)
          }
        },
      })
      .then((s) => {
        conesSub = s
      })

    session
      .declareSubscriber(pathKeyExpr, {
        handler: (sample: Sample) => {
          const raw = sample.payload().toBytes()

          try {
            const msg = pathReader.readMessage(raw) as PathMsg
            setTrack(decodePathMessage(msg))
          } catch (err) {
            console.error('[useZenohCones] Failed to decode Path', err)
          }
        },
      })
      .then((s) => {
        pathSub = s
      })

    return () => {
      conesSub?.undeclare()
      pathSub?.undeclare()
    }
  }, [session, coneReader, pathReader])

  return { cones, track }
}

function decodeConeArrayMessage(msg: ConeArrayMsg): ConeData[] {
  const cones = Array.isArray(msg.cones) ? msg.cones : []

  return cones.flatMap((cone, i) => {
    const position = cone.pose?.position
    const x = position?.x
    const y = position?.y
    const z = position?.z

    if (typeof x !== 'number' || typeof y !== 'number') {
      return []
    }

    const color = (typeof cone.color === 'number' ? cone.color : 0) as ConeColor
    const source = cone.source === 1 ? 'manual' : 'live'

    return [
      {
        id: `sensor:${i}`,
        x,
        y,
        z: typeof z === 'number' ? z : 0,
        color,
        source,
      },
    ]
  })
}

function decodePathMessage(msg: PathMsg): TrackPoint[] {
  const poses = Array.isArray(msg.poses) ? msg.poses : []

  return poses.flatMap((pose) => {
    const position = pose.pose?.position
    const x = position?.x
    const y = position?.y
    const z = position?.z

    if (typeof x !== 'number' || typeof y !== 'number') {
      return []
    }

    return [{ x, y, z: typeof z === 'number' ? z : 0 }]
  })
}
