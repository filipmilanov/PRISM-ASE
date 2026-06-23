import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sample, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../context/useZenohSession'
import { TrackDataProvider } from '../context/TrackDataContext'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { getReader } from '../zenoh/cdr'
import { normalizeControlCommand, normalizeExtraInfo, normalizeOdometry } from '../zenoh/normalize'
import { ThreeDScene } from '../components/three-d-visualization/ThreeDScene'
import type { ConeDatum } from '../components/three-d-visualization/ConeModels'
import type { Pose3D, Quat, Vec3 } from '../zenoh/types'
import { yawFromQuat } from '../zenoh/types'
import {
  CAR_DRIVING_SPEED_THRESHOLD_MPS,
  FS_CONE_COLOR_UNKNOWN,
  THIRTY_FPS_FLUSH_INTERVAL_MS,
} from '../constants'
import { createTrackFingerprint, type TrackFingerprintCone } from '../lib/trackFingerprint'
import type { TelemetrySnapshot } from '../components/three-d-visualization/TelemetryHUD'

const ODOM_TOPIC = '/fsds/testing_only/odom'
const TRACK_TOPIC = '/fsds/prism/testing_only/track'
const EXTRA_INFO_TOPIC = '/fsds/prism/testing_only/extra_info'
const LOADED_TRACK_TOPIC = '/fsds/prism/loaded_track'
const CONTROL_CMD_TOPIC = '/fsds/control_command'
const CLOCK_TOPIC = '/clock'
const TELEMETRY_FLUSH_INTERVAL_MS = 66 // ~15 Hz
type TrackSubscriber = Subscriber | null

export function ThreeDVisualizationPage() {
  const { t } = useTranslation()
  const { contract, session, status } = useZenohSession()
  const hasSession = status === 'connected'

  // Odometry arrives at ~250 Hz. Pose is stored in a ref and applied
  // imperatively in useFrame: no React re-renders of the scene tree.
  const carPoseRef = useRef<Pose3D | null>(null)
  // Blocks odometry writes while the reset RPC is in flight. Set on button
  // confirm, cleared once the RPC resolves (reset() + loadTrack() are both
  // done at that point, so the next odometry is already at track start).
  const resetPendingRef = useRef(false)
  // Latches true once the car has started driving since the last reset. Before
  // this, cones are pinned to their starting positions (any movement is a
  // reset/staging artifact); after it, live cone poses are trusted so
  // knocked-over cones render correctly regardless of how far they're flung.
  const carHasDrivenRef = useRef(false)
  const [cones, setCones] = useState<ConeDatum[]>([])
  const [centerline, setCenterline] = useState<Vec3[]>([])
  const [laps, setLaps] = useState<number>(-1)
  const [dooCounter, setDooCounter] = useState<number>(0)
  const [trackFingerprint, setTrackFingerprint] = useState<string | null>(null)
  const [loadedTrackJson, setLoadedTrackJson] = useState<string | null>(null)

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null)

  const subscribersRef = useRef<Map<string, TrackSubscriber>>(new Map())
  const pendingConesRef = useRef<ConeDatum[] | null>(null)
  const lastCenterlineRef = useRef<Vec3[] | null>(null)
  const lastTrackFingerprintRef = useRef<string | null>(null)
  const lastFlushRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mountedRef = useRef(true)

  // Telemetry flush — throttled to ~15 Hz so the HUD panel doesn't re-render at 250 Hz.
  const pendingTelemetryRef = useRef<TelemetrySnapshot | null>(null)
  const lastTelemetryFlushRef = useRef(0)
  const telemetryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Latest control command — written on every message, merged into the next telemetry flush.
  const controlCmdRef = useRef<{ steering: number; throttle: number; brake: number } | null>(null)
  // Simulation clock time in seconds — updated on every /clock message.
  const simTimeSecRef = useRef<number>(0)

  const scheduleTelemetryFlush = useCallback(() => {
    if (telemetryTimerRef.current !== undefined) return
    const elapsed = Date.now() - lastTelemetryFlushRef.current
    const delay = Math.max(0, TELEMETRY_FLUSH_INTERVAL_MS - elapsed)
    telemetryTimerRef.current = setTimeout(() => {
      telemetryTimerRef.current = undefined
      lastTelemetryFlushRef.current = Date.now()
      if (!mountedRef.current) {
        pendingTelemetryRef.current = null
        return
      }
      const snap = pendingTelemetryRef.current
      if (snap !== null) {
        pendingTelemetryRef.current = null
        setTelemetry(snap)
      }
    }, delay)
  }, [])

  // Throttled cone flush (~30 fps). Car pose bypasses the throttle.
  const scheduleFlush = useCallback(() => {
    if (timerRef.current !== undefined) return

    const elapsed = Date.now() - lastFlushRef.current
    const delay = Math.max(0, THIRTY_FPS_FLUSH_INTERVAL_MS - elapsed)

    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      lastFlushRef.current = Date.now()

      if (!mountedRef.current) {
        pendingConesRef.current = null
        return
      }

      const coneList = pendingConesRef.current
      if (coneList !== null) {
        pendingConesRef.current = null
        // Empty samples are transient partials — ignore them. Otherwise only
        // commit when a cone actually moved: the track topic publishes
        // continuously, so without this every flush would hand ConeModels a new
        // array and force a full instance-matrix + bounding-sphere rebuild ~30×/s
        // even while the cones are static. Returning `prev` makes React bail out.
        setCones((prev) => (coneList.length === 0 || conesEqual(prev, coneList) ? prev : coneList))
      }
    }, delay)
  }, [])

  const teardownAll = useCallback(() => {
    try {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current)
        timerRef.current = undefined
      }
      if (telemetryTimerRef.current !== undefined) {
        clearTimeout(telemetryTimerRef.current)
        telemetryTimerRef.current = undefined
      }
      pendingConesRef.current = null
      pendingTelemetryRef.current = null

      const subs = subscribersRef.current
      for (const [, subscriber] of subs) {
        if (subscriber) {
          void subscriber.undeclare().catch(() => {
            // Swallow undeclare errors during teardown
          })
        }
      }
      subs.clear()
    } catch {
      // Ignore any cleanup errors
    }
  }, [])

  useEffect(() => {
    if (!session || !contract || !hasSession) {
      teardownAll()
      return
    }

    let cancelled = false
    const subs = subscribersRef.current

    async function subscribeAll() {
      // Odometry — flushed immediately, no throttle.
      const odomMeta = contract!.interfaces.topics[ODOM_TOPIC]
      if (odomMeta && !subs.has(ODOM_TOPIC)) {
        subs.set(ODOM_TOPIC, null)
        try {
          const reader = getReader('nav_msgs/Odometry')
          const subscriber = await session!.declareSubscriber(odomMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const datum = normalizeOdometry(value)
                if (!resetPendingRef.current) {
                  carPoseRef.current = datum.pose
                }
                const cmd = controlCmdRef.current
                const vx = datum.velocity.linear.x
                const vy = datum.velocity.linear.y
                const speedMps = Math.hypot(vx, vy)
                // Once the car is clearly moving, trust live cone poses from here on
                // (until the next reset clears this latch).
                if (!carHasDrivenRef.current && speedMps > CAR_DRIVING_SPEED_THRESHOLD_MPS) {
                  carHasDrivenRef.current = true
                }
                pendingTelemetryRef.current = {
                  speedMps,
                  yawDeg: (yawFromQuat(datum.pose.orientation) * 180) / Math.PI,
                  yawRateDegPerS: (datum.velocity.angular.z * 180) / Math.PI,
                  posX: datum.pose.position.x,
                  posY: datum.pose.position.y,
                  steeringNorm: cmd?.steering ?? null,
                  throttle: cmd?.throttle ?? null,
                  brake: cmd?.brake ?? null,
                }
                scheduleTelemetryFlush()
              } catch {
                /* ignore */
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

      // Track cones — throttled to ~30 fps.
      const trackMeta = contract!.interfaces.topics[TRACK_TOPIC]
      if (trackMeta && !subs.has(TRACK_TOPIC)) {
        subs.set(TRACK_TOPIC, null)
        try {
          const reader = getReader('fs_msgs/Track')
          const subscriber = await session!.declareSubscriber(trackMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const nextCones = normalizeTrackCones(value, carHasDrivenRef.current)
                pendingConesRef.current = nextCones
                // Centerline is static track geometry. Only push to state on change.
                const nextCenterline = extractCenterlinePoints(value)
                // Ignore transient empty/partial track frames: they carry no
                // track identity, so never downgrade a known fingerprint back to
                // null. Without this guard the fingerprint oscillates null↔real
                // and the segment lifecycle treats every flip as a track change,
                // wiping segments/overrides (and hammering the backend). Mirrors
                // the centerline guard below.
                const nextTrackFingerprint =
                  nextCenterline.length > 0 && nextCones.length > 0
                    ? createTrackFingerprint(nextCenterline, toTrackFingerprintCones(nextCones))
                    : null
                if (
                  nextTrackFingerprint !== null &&
                  nextTrackFingerprint !== lastTrackFingerprintRef.current
                ) {
                  lastTrackFingerprintRef.current = nextTrackFingerprint
                  setTrackFingerprint(nextTrackFingerprint)
                  lastCenterlineRef.current = nextCenterline
                  setCenterline(nextCenterline)
                } else if (
                  nextCenterline.length > 0 &&
                  !centerlinesEqual(lastCenterlineRef.current, nextCenterline)
                ) {
                  lastCenterlineRef.current = nextCenterline
                  setCenterline(nextCenterline)
                }
                scheduleFlush()
              } catch {
                /* ignore */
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

      // Extra info (lap counter): low-frequency, no throttle needed.
      const extraInfoMeta = contract!.interfaces.topics[EXTRA_INFO_TOPIC]
      if (extraInfoMeta && !subs.has(EXTRA_INFO_TOPIC)) {
        subs.set(EXTRA_INFO_TOPIC, null)
        try {
          const reader = getReader('fs_msgs/ExtraInfo')
          const subscriber = await session!.declareSubscriber(extraInfoMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const { laps: nextLaps, dooCounter: nextDoo } = normalizeExtraInfo(value)
                // Transient incomplete/invalid lap samples should not clear the
                // active segment highlight or reset the lap timer; keep the last
                // valid lap value.
                if (nextLaps >= 0) {
                  setLaps(nextLaps)
                }
                setDooCounter(nextDoo)
              } catch {
                /* ignore */
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(EXTRA_INFO_TOPIC, subscriber)
          }
        } catch {
          subs.delete(EXTRA_INFO_TOPIC)
        }
      }

      const loadedTrackKeyExpr = contractKeyExprs(contract!)?.loadedTrack
      if (loadedTrackKeyExpr && !subs.has(LOADED_TRACK_TOPIC)) {
        subs.set(LOADED_TRACK_TOPIC, null)
        try {
          const reader = getReader('std_msgs/String')
          const subscriber = await session!.declareSubscriber(loadedTrackKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as { data?: string }
                if (value.data) {
                  setLoadedTrackJson(value.data)
                }
              } catch {
                /* ignore */
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(LOADED_TRACK_TOPIC, subscriber)
          }
        } catch {
          subs.delete(LOADED_TRACK_TOPIC)
        }
      }

      // Control command — steering, throttle, brake. Optional: not all contracts expose it.
      const controlCmdMeta = contract!.interfaces.topics[CONTROL_CMD_TOPIC]
      if (controlCmdMeta && !subs.has(CONTROL_CMD_TOPIC)) {
        subs.set(CONTROL_CMD_TOPIC, null)
        try {
          const reader = getReader('fs_msgs/ControlCommand')
          const subscriber = await session!.declareSubscriber(controlCmdMeta.zenohKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const cmd = normalizeControlCommand(value)
                controlCmdRef.current = {
                  steering: cmd.steering,
                  throttle: cmd.throttle,
                  brake: cmd.brake,
                }
              } catch {
                /* ignore */
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(CONTROL_CMD_TOPIC, subscriber)
          }
        } catch {
          subs.delete(CONTROL_CMD_TOPIC)
        }
      }

      // Simulation clock — used by LapTimer for accurate pause-aware timing.
      // Falls back to contract.zenoh.topics if not present in interfaces.topics.
      const clockKeyExpr =
        contract!.interfaces.topics[CLOCK_TOPIC]?.zenohKeyExpr ??
        contract!.zenoh.topics[CLOCK_TOPIC]
      if (clockKeyExpr && !subs.has(CLOCK_TOPIC)) {
        subs.set(CLOCK_TOPIC, null)
        try {
          const reader = getReader('rosgraph_msgs/Clock')
          const subscriber = await session!.declareSubscriber(clockKeyExpr, {
            handler: (sample: Sample) => {
              if (cancelled || !mountedRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const msg = reader.readMessage(payload) as {
                  clock?: { sec?: number; nanosec?: number }
                }
                const stamp = msg.clock
                if (stamp && typeof stamp.sec === 'number' && typeof stamp.nanosec === 'number') {
                  simTimeSecRef.current = stamp.sec + stamp.nanosec / 1e9
                }
              } catch {
                /* ignore */
              }
            },
          })
          if (cancelled) {
            void subscriber.undeclare()
          } else {
            subs.set(CLOCK_TOPIC, subscriber)
          }
        } catch {
          subs.delete(CLOCK_TOPIC)
        }
      }
    }

    void subscribeAll()

    return () => {
      cancelled = true
      mountedRef.current = false
      teardownAll()
    }
  }, [session, contract, hasSession, scheduleFlush, scheduleTelemetryFlush, teardownAll])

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
    <Box
      sx={{
        height: 'calc(100dvh - var(--prism-app-bar-height))',
        minHeight: 0,
        minWidth: 0,
        overflow: 'hidden',
        width: '100%',
      }}
    >
      <TrackDataProvider
        cones={cones}
        centerline={centerline}
        trackFingerprint={trackFingerprint}
        loadedTrackJson={loadedTrackJson}
      >
        <ThreeDScene
          carPoseRef={carPoseRef}
          controlCmdRef={controlCmdRef}
          cones={cones}
          centerline={centerline}
          laps={laps}
          dooCounter={dooCounter}
          telemetry={telemetry}
          simTimeSecRef={simTimeSecRef}
          onReset={() => {
            controlCmdRef.current = null
            resetPendingRef.current = true
            carHasDrivenRef.current = false
          }}
          onResetComplete={() => {
            resetPendingRef.current = false
          }}
        />
      </TrackDataProvider>
    </Box>
  )
}

function toTrackFingerprintCones(cones: ConeDatum[]): TrackFingerprintCone[] {
  return cones.map((cone) => ({
    x: cone.startingPosition.x,
    y: cone.startingPosition.y,
    color: cone.color,
  }))
}

// ---- Track message deserialization ----------------------------------------

interface TrackMessage {
  track?: Array<{
    starting_location?: { x?: number; y?: number; z?: number }
    pose?: {
      position?: { x?: number; y?: number; z?: number }
      orientation?: { x?: number; y?: number; z?: number; w?: number }
    }
    color?: number
  }>
  centerline?: Array<{ x?: number; y?: number; z?: number }>
}

const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 }

// Squared position tolerance (m²) for treating two cone samples as unchanged.
// (0.01 m)² = 1 cm — well below how far a knocked cone moves, above physics jitter.
const CONE_POS_EPSILON_SQ = 0.0001

// Cheap per-flush dedup: returns true when both arrays describe the same cones
// (same count, color, and near-identical pose). Cones are emitted in a stable
// order, so an index-wise compare is valid; if the order ever changes this just
// returns false and the cones update as before. O(N), no allocations.
function conesEqual(a: ConeDatum[], b: ConeDatum[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const ca = a[i]
    const cb = b[i]
    if (ca.color !== cb.color) return false
    const dx = ca.position.x - cb.position.x
    const dy = ca.position.y - cb.position.y
    const dz = ca.position.z - cb.position.z
    if (dx * dx + dy * dy + dz * dz > CONE_POS_EPSILON_SQ) return false
    // Quaternion dot near ±1 means the same orientation.
    const dot =
      ca.orientation.x * cb.orientation.x +
      ca.orientation.y * cb.orientation.y +
      ca.orientation.z * cb.orientation.z +
      ca.orientation.w * cb.orientation.w
    if (Math.abs(dot) < 0.9999) return false
  }
  return true
}

// Fast static-track guard: compare centerline arrays by length and endpoints.
// Track geometry can be large and arrives repeatedly, so avoid per-sample full scans here.
function centerlinesEqual(a: Vec3[] | null, b: Vec3[]): boolean {
  if (a === null || a.length !== b.length) return false
  if (a.length === 0) return true
  const a0 = a[0]
  const b0 = b[0]
  const aN = a[a.length - 1]
  const bN = b[b.length - 1]
  return (
    a0.x === b0.x &&
    a0.y === b0.y &&
    a0.z === b0.z &&
    aN.x === bN.x &&
    aN.y === bN.y &&
    aN.z === bN.z
  )
}

function extractCenterlinePoints(value: Record<string, unknown>): Vec3[] {
  const msg = value as unknown as TrackMessage
  const centerline = msg.centerline
  if (!centerline || !Array.isArray(centerline)) return []
  return centerline
    .filter(
      (p): p is { x: number; y: number; z: number } =>
        typeof p.x === 'number' && typeof p.y === 'number' && typeof p.z === 'number',
    )
    .map((p) => ({ x: p.x, y: p.y, z: p.z }) as Vec3)
}

function normalizeTrackCones(value: Record<string, unknown>, carHasDriven: boolean): ConeDatum[] {
  const msg = value as unknown as TrackMessage
  const track = msg.track
  if (!track || !Array.isArray(track)) return []

  const result: ConeDatum[] = []
  for (const cone of track) {
    const pos = cone?.pose?.position
    const ori = cone?.pose?.orientation
    const startingPos = cone?.starting_location
    if (
      !pos ||
      typeof pos.x !== 'number' ||
      typeof pos.y !== 'number' ||
      typeof pos.z !== 'number' ||
      !startingPos ||
      typeof startingPos.x !== 'number' ||
      typeof startingPos.y !== 'number' ||
      typeof startingPos.z !== 'number'
    ) {
      continue
    }
    const color = typeof cone.color === 'number' ? cone.color : FS_CONE_COLOR_UNKNOWN
    const starting = { x: startingPos.x, y: startingPos.y, z: startingPos.z } as Vec3

    // Before the car has driven this run, any cone displacement is a reset/staging
    // artifact (AirSim shuffles cone actors to spurious positions after a reset,
    // with no reliable "settled" signal), so pin cones to their starting pose.
    // Once the car has started driving, trust the live physics pose so cones the
    // car knocks over render correctly — no matter how far they're flung.
    if (!carHasDriven) {
      result.push({
        position: starting,
        startingPosition: starting,
        orientation: IDENTITY_QUAT,
        color,
      })
      continue
    }

    const liveOri: Quat =
      ori &&
      typeof ori.x === 'number' &&
      typeof ori.y === 'number' &&
      typeof ori.z === 'number' &&
      typeof ori.w === 'number'
        ? ({ x: ori.x, y: ori.y, z: ori.z, w: ori.w } as Quat)
        : IDENTITY_QUAT

    result.push({
      position: { x: pos.x, y: pos.y, z: pos.z } as Vec3,
      startingPosition: starting,
      orientation: liveOri,
      color,
    })
  }
  return result
}

export default ThreeDVisualizationPage
