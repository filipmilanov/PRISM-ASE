import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sample, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../../context/useZenohSession'
import { TrackDataProvider } from '../../context/TrackDataContext'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import { getReader } from '../../zenoh/cdr'
import {
  normalizeControlCommand,
  normalizeExtraInfo,
  normalizeOdometry,
} from '../../zenoh/normalize'
import { ThreeDScene } from './ThreeDScene'
import type { ConeDatum } from './ConeModels'
import type { Pose3D, Quat, Vec3 } from '../../zenoh/types'
import { yawFromQuat } from '../../zenoh/types'
import { FS_CONE_COLOR_UNKNOWN, THIRTY_FPS_FLUSH_INTERVAL_MS } from '../../constants'
import { createTrackFingerprint, type TrackFingerprintCone } from '../../lib/trackFingerprint'
import type { TelemetrySnapshot } from './TelemetryHUD'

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
  // Blocks odometry writes during a reset. Set on button confirm.
  // Cleared only once the backend RPC has resolved AND we've received several
  // consecutive odometry messages at the same position (the car has settled at
  // track start). This prevents the intermediate PlayerStart position — where
  // AirSim briefly places the car between reset() and loadTrack() — from ever
  // reaching carPoseRef.
  const resetPendingRef = useRef(false)
  const resetRpcDoneRef = useRef(false)
  const resetStableCountRef = useRef(0)
  const resetLastPosRef = useRef<{ x: number; y: number } | null>(null)
  const resetFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const RESET_STABLE_REQUIRED = 8 // consecutive messages within threshold = ~32 ms at 250 Hz
  const RESET_STABLE_DIST = 0.3 // metres — tolerance for "same position"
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
        // Empty samples are transient partials. Ignore them.
        setCones((prev) => (coneList.length === 0 ? prev : coneList))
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
      if (resetFallbackTimerRef.current !== null) {
        clearTimeout(resetFallbackTimerRef.current)
        resetFallbackTimerRef.current = null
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
                if (resetPendingRef.current) {
                  if (resetRpcDoneRef.current) {
                    // Count consecutive messages at approximately the same position.
                    // The car is stable once it has stopped teleporting (PlayerStart →
                    // track start). Only then let it through to carPoseRef.
                    const p = datum.pose.position
                    const last = resetLastPosRef.current
                    if (
                      last !== null &&
                      Math.hypot(p.x - last.x, p.y - last.y) < RESET_STABLE_DIST
                    ) {
                      resetStableCountRef.current += 1
                      if (resetStableCountRef.current >= RESET_STABLE_REQUIRED) {
                        resetPendingRef.current = false
                        resetRpcDoneRef.current = false
                        resetStableCountRef.current = 0
                        resetLastPosRef.current = null
                        if (resetFallbackTimerRef.current !== null) {
                          clearTimeout(resetFallbackTimerRef.current)
                          resetFallbackTimerRef.current = null
                        }
                        carPoseRef.current = datum.pose
                      }
                    } else {
                      // Position changed — car is still teleporting; reset counter.
                      resetStableCountRef.current = 1
                      resetLastPosRef.current = { x: p.x, y: p.y }
                    }
                  }
                } else {
                  carPoseRef.current = datum.pose
                }
                const cmd = controlCmdRef.current
                const vx = datum.velocity.linear.x
                const vy = datum.velocity.linear.y
                pendingTelemetryRef.current = {
                  speedMps: Math.hypot(vx, vy),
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
                const nextCones = normalizeTrackCones(value)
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
            carPoseRef.current = null
            controlCmdRef.current = null
            resetPendingRef.current = true
            resetRpcDoneRef.current = false
            resetStableCountRef.current = 0
            resetLastPosRef.current = null
            if (resetFallbackTimerRef.current !== null) {
              clearTimeout(resetFallbackTimerRef.current)
              resetFallbackTimerRef.current = null
            }
          }}
          onResetComplete={() => {
            // RPC done — start watching for a stable settled position.
            resetRpcDoneRef.current = true
            resetStableCountRef.current = 0
            resetLastPosRef.current = null
            // Fallback: force-open the gate after 3 s in case stability is
            // never reached (e.g. car continuously moving at start position).
            if (resetFallbackTimerRef.current !== null) clearTimeout(resetFallbackTimerRef.current)
            resetFallbackTimerRef.current = setTimeout(() => {
              resetPendingRef.current = false
              resetRpcDoneRef.current = false
              resetFallbackTimerRef.current = null
            }, 3000)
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

function normalizeTrackCones(value: Record<string, unknown>): ConeDatum[] {
  const msg = value as unknown as TrackMessage
  const track = msg.track
  if (!track || !Array.isArray(track)) return []

  const result: ConeDatum[] = []
  for (const cone of track) {
    const pos = cone?.pose?.position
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
    // Always render at the static starting position and upright orientation.
    // During AirSim reset, getRefereeState() reads cone actors at intermediate
    // staging positions, producing spurious X/Y/Z values and wrong orientations.
    // There is no reliable client-side signal for when the physics has settled,
    // so we never use the live pose for rendering. The dooCounter tracks which
    // cones were hit; the 3D knocked-pose visualisation is not worth the instability.
    result.push({
      position: { x: startingPos.x, y: startingPos.y, z: startingPos.z } as Vec3,
      startingPosition: { x: startingPos.x, y: startingPos.y, z: startingPos.z } as Vec3,
      orientation: IDENTITY_QUAT,
      color,
    })
  }
  return result
}
