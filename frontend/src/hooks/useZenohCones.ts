import { useEffect, useMemo, useState } from 'react'
import type { Session, Sample } from '@eclipse-zenoh/zenoh-ts'
import type { ConeColor, ConeData } from '../pages/cone-map/types'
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

export function useZenohCones(session: Session | null) {
  const [cones, setCones] = useState<ConeData[]>([])
  const reader = useMemo(() => getReader('prism_msgs/ConeArray'), [])

  useEffect(() => {
    if (!session) return

    const keyExpr =
      '42/cones/prism_msgs::msg::dds_::ConeArray_/RIHS01_25959da822d74a91a7d4c8ad8178b599e2d0da93935893e14b184b1d26478537'

    let sub: Awaited<ReturnType<typeof session.declareSubscriber>> | undefined

    session
      .declareSubscriber(keyExpr, {
        handler: (sample: Sample) => {
          const raw = sample.payload().toBytes()

          try {
            const msg = reader.readMessage(raw) as ConeArrayMsg
            const decoded = decodeConeArrayMessage(msg)

            setCones(
              decoded.map((c) => ({
                ...c,
                x: c.x,
                y: c.y,
                z: (c.z ?? 0),
              })),
            )
          } catch (err) {
            console.error('[useZenohCones] Failed to decode ConeArray', err)
          }
        },
      })
      .then((s) => {
        sub = s
      })

    return () => {
      sub?.undeclare()
    }
  }, [session, reader])

  return cones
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
