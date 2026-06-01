import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sample, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../../context/useZenohSession'
import { getReader } from '../../zenoh/cdr'
import { normalizeOdometry } from '../../zenoh/normalize'
import { ThreeDScene } from './ThreeDScene'
import type { ConeDatum } from './ConeModels'
import type { Pose3D, Quat, Vec3 } from '../../zenoh/types'

/** ROS topic paths we subscribe to. */
const ODOM_TOPIC = '/fsds/testing_only/odom'
const TRACK_TOPIC = '/fsds/prism/testing_only/track'

/** Throttle React state updates to ~30 fps. */
const FLUSH_INTERVAL_MS = 33

/**
 * Page component for the "3D Visualization" view.
 *
 * Subscribes to two Zenoh topics (odometry + track) and renders a live
 * three.js scene with the racecar model and track cones.
 */
export function ThreeDVisualizationPage() {
  const { t } = useTranslation()
  const { contract, session, status } = useZenohSession()
  const hasSession = status === 'connected'

  const [carPose, setCarPose] = useState<Pose3D | null>(null)
  const [cones, setCones] = useState<ConeDatum[]>([])

  // ── Refs for non-reactive subscriber tracking ──────────────
  const subscribersRef = useRef<Map<string, Subscriber>>(new Map())

  // Pending data accumulated between flushes.
  const pendingCarPoseRef = useRef<Pose3D | null>(null)
  const pendingConesRef = useRef<ConeDatum[] | null>(null)

  // Throttle timer.
  const lastFlushRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // ── Throttled flush to React state ─────────────────────────
  const scheduleFlush = useCallback(() => {
    if (timerRef.current !== undefined) return

    const elapsed = Date.now() - lastFlushRef.current
    const delay = Math.max(0, FLUSH_INTERVAL_MS - elapsed)

    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      lastFlushRef.current = Date.now()

      // Snapshot pending data before setState.
      const pose = pendingCarPoseRef.current
      const coneList = pendingConesRef.current

      if (pose !== null) {
        pendingCarPoseRef.current = null
        setCarPose(pose)
      }
      if (coneList !== null) {
        pendingConesRef.current = null
        setCones(coneList)
      }
    }, delay)
  }, [])

  // ── Tear down all subscribers ──────────────────────────────
  const teardownAll = useCallback(() => {
    const subs = subscribersRef.current
    for (const [, subscriber] of subs) {
      void subscriber.undeclare()
    }
    subs.clear()
  }, [])

  // ── Subscribe to odom + track topics ───────────────────────
  useEffect(() => {
    if (!session || !contract || !hasSession) {
      teardownAll()
      return
    }

    let cancelled = false
    const subs = subscribersRef.current

    async function subscribeAll() {
      // --- Odometry subscriber ---
      const odomMeta = contract!.interfaces.topics[ODOM_TOPIC]
      if (odomMeta && !subs.has(ODOM_TOPIC)) {
        subs.set(ODOM_TOPIC, null as unknown as Subscriber)
        try {
          const reader = getReader('nav_msgs/Odometry')
          const subscriber = await session!.declareSubscriber(odomMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const datum = normalizeOdometry(value)
                pendingCarPoseRef.current = datum.pose
                scheduleFlush()
              } catch {
                // Silently ignore deserialization errors for live stream.
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(ODOM_TOPIC, subscriber)
          }
        } catch {
          subs.delete(ODOM_TOPIC)
        }
      }

      // --- Track subscriber ---
      const trackMeta = contract!.interfaces.topics[TRACK_TOPIC]
      if (trackMeta && !subs.has(TRACK_TOPIC)) {
        subs.set(TRACK_TOPIC, null as unknown as Subscriber)
        try {
          const reader = getReader('fs_msgs/Track')
          const subscriber = await session!.declareSubscriber(trackMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const coneData = normalizeTrackCones(value)
                pendingConesRef.current = coneData
                scheduleFlush()
              } catch {
                // Silently ignore deserialization errors for live stream.
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(TRACK_TOPIC, subscriber)
          }
        } catch {
          subs.delete(TRACK_TOPIC)
        }
      }
    }

    void subscribeAll()

    return () => {
      cancelled = true
      teardownAll()
    }
  }, [session, contract, hasSession, scheduleFlush, teardownAll])

  // ── Cleanup on unmount ─────────────────────────────────────
  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  // ── Render ─────────────────────────────────────────────────
  if (!hasSession) {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          minHeight: '60vh',
          gap: 2,
        }}
      >
        <CircularProgress size={36} sx={{ color: 'grey.500' }} />
        <Typography variant="body2" color="text.secondary">
          {t('threeDVisualization.waitingForConnection')}
        </Typography>
      </Box>
    )
  }

  return (
    <Box sx={{ height: 'calc(100vh - 64px)', width: '100%' }}>
      <ThreeDScene carPose={carPose} cones={cones} />
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Internal: extract cone data from the deserialized fs_msgs/Track message
// ---------------------------------------------------------------------------

interface TrackMessage {
  track?: Array<{
    pose?: {
      position?: { x?: number; y?: number; z?: number }
      orientation?: { x?: number; y?: number; z?: number; w?: number }
    }
    color?: number
  }>
}

/** Identity quaternion — used when a cone has no orientation in the message. */
const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 }

function normalizeTrackCones(value: Record<string, unknown>): ConeDatum[] {
  const msg = value as unknown as TrackMessage
  const track = msg.track
  if (!track || !Array.isArray(track)) return []

  const result: ConeDatum[] = []
  for (const cone of track) {
    const pos = cone?.pose?.position
    if (
      !pos ||
      typeof pos.x !== 'number' ||
      typeof pos.y !== 'number' ||
      typeof pos.z !== 'number'
    ) {
      continue
    }
    // FSDS simulates cone physics, so the track message gives each cone a live
    // orientation (they can be knocked over). Fall back to upright if missing.
    const ori = cone?.pose?.orientation
    const orientation: Quat =
      ori &&
      typeof ori.x === 'number' &&
      typeof ori.y === 'number' &&
      typeof ori.z === 'number' &&
      typeof ori.w === 'number'
        ? { x: ori.x, y: ori.y, z: ori.z, w: ori.w }
        : IDENTITY_QUAT
    const color = typeof cone.color === 'number' ? cone.color : 4 // UNKNOWN
    result.push({
      position: { x: pos.x, y: pos.y, z: pos.z } as Vec3,
      orientation,
      color,
    })
  }
  return result
}
