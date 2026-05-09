import { useEffect, useMemo, useRef, useState } from 'react'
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

const DISPLAY_SCALE_MULTIPLIER = 2

export function useZenohCones(session: Session | null) {
  const [cones, setCones] = useState<ConeData[]>([])
  const reader = useMemo(() => getReader('prism_msgs/ConeArray'), [])

  const scaleRef = useRef<number | null>(null)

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

            // Compute a scale from the live extent once, then keep it stable.
            if (scaleRef.current == null) {
              scaleRef.current = computeInitialScale(decoded)
            }
            const scale = (scaleRef.current ?? 1) * DISPLAY_SCALE_MULTIPLIER

            setCones(
              decoded.map((c) => ({
                ...c,
                x: c.x / scale,
                y: c.y / scale,
                z: (c.z ?? 0) / scale,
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
      scaleRef.current = null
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

function computeInitialScale(cones: ConeData[]): number {
  const TARGET_EXTENT = 25
  if (cones.length === 0) return 1

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity

  for (const c of cones) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue
    minX = Math.min(minX, c.x)
    maxX = Math.max(maxX, c.x)
    minY = Math.min(minY, c.y)
    maxY = Math.max(maxY, c.y)
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return 1
  }

  const spanX = Math.max(1e-6, maxX - minX)
  const spanY = Math.max(1e-6, maxY - minY)
  const span = Math.max(spanX, spanY)

  const paddedSpan = span * 1.2

  const scale = paddedSpan / (2 * TARGET_EXTENT)
  return Math.max(1, scale)
}
