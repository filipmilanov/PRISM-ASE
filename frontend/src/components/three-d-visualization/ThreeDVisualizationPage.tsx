import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Sample } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../../context/useZenohSession'
import { TrackDataProvider } from '../../context/TrackDataContext'
import { contractKeyExprs } from '../../lib/contractKeyExprs'
import { getReader } from '../../zenoh/cdr'
import { decodeInWorker } from '../../lib/cdr-worker-client'
import {
  normalizeControlCommand,
  normalizeExtraInfo,
  normalizeOdometry,
} from '../../zenoh/normalize'
import { useThrottledState } from '../../hooks/useThrottledState'
import { useZenohChannel } from '../../hooks/useZenohChannel'
import { ThreeDScene } from './ThreeDScene'
import type { ConeDatum } from './ConeModels'
import type { Pose3D, Quat, Vec3 } from '../../zenoh/types'
import { yawFromQuat } from '../../zenoh/types'
import {
  FS_CONE_COLOR_BLUE,
  FS_CONE_COLOR_ORANGE_BIG,
  FS_CONE_COLOR_ORANGE_SMALL,
  FS_CONE_COLOR_UNKNOWN,
  FS_CONE_COLOR_YELLOW,
} from '../../constants'
import { createTrackFingerprint, type TrackFingerprintCone } from '../../lib/trackFingerprint'
import { createSubscriptionScope } from '../../lib/zenoh-subscription'
import type { TelemetrySnapshot } from './TelemetryHUD'

const ODOM_TOPIC = '/fsds/testing_only/odom'
const TRACK_TOPIC = '/fsds/prism/testing_only/track'
const EXTRA_INFO_TOPIC = '/fsds/prism/testing_only/extra_info'
const LOADED_TRACK_TOPIC = '/fsds/prism/loaded_track'
const CONTROL_CMD_TOPIC = '/fsds/control_command'
const CLOCK_TOPIC = '/clock'
const TELEMETRY_FLUSH_INTERVAL_MS = 66 // ~15 Hz

const TRACK_STATE_STORAGE_KEY = 'prism.track-state'
// Stored separately to avoid parsing the bulk track JSON on each update.
const CAR_POSE_STORAGE_KEY = 'prism.car-pose'
const CAR_POSE_PERSIST_INTERVAL_MS = 500

// Telemetry fields derived purely from odometry; the control-command-derived
// fields (steering/throttle/brake) are merged in at flush time.
type TelemetryCore = Pick<
  TelemetrySnapshot,
  'speedMps' | 'yawDeg' | 'yawRateDegPerS' | 'posX' | 'posY'
>

type CachedTrackState = {
  cones: ConeDatum[]
  centerline: Vec3[]
  trackFingerprint: string | null
  loadedTrackJson: string | null
  carPose: Pose3D | null
}

function loadCachedTrackState(): CachedTrackState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(TRACK_STATE_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const cached = JSON.parse(raw) as {
      v?: number
      cones?: ConeDatum[]
      centerline?: Vec3[]
      trackFingerprint?: string | null
      loadedTrackJson?: string | null
      carPose?: Pose3D | null
    }
    if (cached.cones?.length && cached.centerline?.length) {
      let carPose = cached.carPose ?? null
      try {
        const poseRaw = window.sessionStorage.getItem(CAR_POSE_STORAGE_KEY)
        if (poseRaw) carPose = JSON.parse(poseRaw) as Pose3D
      } catch {
        /* ignore */
      }
      return {
        cones: cached.cones,
        centerline: cached.centerline,
        trackFingerprint: cached.trackFingerprint ?? null,
        loadedTrackJson: cached.loadedTrackJson ?? null,
        carPose,
      }
    }
  } catch (err) {
    void err
  }
  return null
}

function persistCachedCarPose(carPose: Pose3D, lastPersistedAtRef: { current: number }): void {
  if (typeof window === 'undefined') return
  const now = Date.now()
  if (now - lastPersistedAtRef.current < CAR_POSE_PERSIST_INTERVAL_MS) return
  lastPersistedAtRef.current = now
  try {
    window.sessionStorage.setItem(CAR_POSE_STORAGE_KEY, JSON.stringify(carPose))
  } catch {
    // Best-effort visual fallback only.
  }
}

export function ThreeDVisualizationPage() {
  const { t } = useTranslation()
  const { contract, session, status, resetGeneration } = useZenohSession()
  const hasSession = status === 'connected'

  // Toggled during raceline service calls to free the TCP link.
  const serviceCallActiveRef = useRef(false)
  const [serviceCallActive, setServiceCallActive] = useState(false)
  const bumpServiceCallTick = useCallback(() => {
    setServiceCallActive(serviceCallActiveRef.current)
  }, [])

  const streamEnabled = hasSession && !serviceCallActive

  const [initialTrackState] = useState(loadCachedTrackState)

  // Odometry: subscriber callback → ref (no React re-renders).
  const odomMeta = contract?.interfaces?.topics?.[ODOM_TOPIC]
  if (contract && !odomMeta) {
    console.warn('[3d-viz] Odometry topic not in contract interfaces:', ODOM_TOPIC)
  }
  const odomRef = useZenohChannel<Pose3D>(
    session,
    odomMeta?.zenohKeyExpr ?? null,
    'nav_msgs/Odometry',
    (raw) => normalizeOdometry(raw).pose,
    () => streamEnabled,
  )
  const carPoseRef = odomRef

  // Live control command (steering/throttle/brake) — drives the wheel-steering
  // visualization and the steering/throttle/brake telemetry fields.
  const controlCmdMeta = contract?.interfaces?.topics?.[CONTROL_CMD_TOPIC]
  const controlCmdRef = useZenohChannel<{ steering: number; throttle: number; brake: number }>(
    session,
    controlCmdMeta?.zenohKeyExpr ?? null,
    'fs_msgs/ControlCommand',
    (raw) => {
      const cmd = normalizeControlCommand(raw)
      return { steering: cmd.steering, throttle: cmd.throttle, brake: cmd.brake }
    },
    () => streamEnabled,
  )

  // Second odometry channel feeding the telemetry HUD: decodes the velocity the
  // pose channel discards. useZenohChannel decodes at rAF (~60 Hz), so this stays
  // cheap and leaves the pose path above untouched.
  const telemetryCoreRef = useZenohChannel<TelemetryCore>(
    session,
    odomMeta?.zenohKeyExpr ?? null,
    'nav_msgs/Odometry',
    (raw) => {
      const datum = normalizeOdometry(raw)
      return {
        speedMps: Math.hypot(datum.velocity.linear.x, datum.velocity.linear.y),
        yawDeg: (yawFromQuat(datum.pose.orientation) * 180) / Math.PI,
        yawRateDegPerS: (datum.velocity.angular.z * 180) / Math.PI,
        posX: datum.pose.position.x,
        posY: datum.pose.position.y,
      }
    },
    () => streamEnabled,
  )

  // Simulation clock seconds — updated on every /clock message; drives LapTimer.
  const simTimeSecRef = useRef(0)

  const [cones, setConesBatched] = useThrottledState<ConeDatum[]>(
    () => initialTrackState?.cones ?? [],
  )
  const [centerline, setCenterline] = useState<Vec3[]>(() => initialTrackState?.centerline ?? [])
  const [laps, setLaps] = useState<number>(-1)
  const [dooCounter, setDooCounter] = useState<number>(0)
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null)

  // Clear the active segment highlight when the simulation is reset.
  useEffect(() => {
    if (resetGeneration !== lastResetGenerationRef.current) {
      lastResetGenerationRef.current = resetGeneration
      setLaps(-1)
    }
  }, [resetGeneration])

  // Restore car pose from sessionStorage on mount (visible before first odom message).
  useEffect(() => {
    if (carPoseRef.current === null && initialTrackState?.carPose) {
      carPoseRef.current = initialTrackState.carPose
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot seed on mount
  }, [])
  const [trackFingerprint, setTrackFingerprint] = useState<string | null>(
    () => initialTrackState?.trackFingerprint ?? null,
  )
  const [loadedTrackJson, setLoadedTrackJson] = useState<string | null>(
    () => initialTrackState?.loadedTrackJson ?? null,
  )

  const streamGenerationRef = useRef(0)
  const lastResetGenerationRef = useRef(resetGeneration)
  const lastCenterlineRef = useRef<Vec3[] | null>(initialTrackState?.centerline ?? null)
  const lastTrackFingerprintRef = useRef<string | null>(initialTrackState?.trackFingerprint ?? null)
  const mountedRef = useRef(true)
  const lastPersistedRef = useRef<string | null>(null)
  const lastCarPosePersistedAtRef = useRef(0)

  const applyStaticTrackJson = useCallback(
    (trackJson: string) => {
      const parsed = parseLoadedTrackJson(trackJson)
      if (!parsed) return
      setLoadedTrackJson(trackJson)
      setConesBatched(() => parsed.cones)
      setCenterline(parsed.centerline)
      lastCenterlineRef.current = parsed.centerline
      lastTrackFingerprintRef.current = parsed.fingerprint
      setTrackFingerprint(parsed.fingerprint)
    },
    [setConesBatched],
  )

  const deactivateStream = useCallback(() => {
    streamGenerationRef.current += 1
  }, [])

  useEffect(() => {
    if (!session || !contract || !streamEnabled) {
      deactivateStream()
      return
    }

    const scope = createSubscriptionScope(session, '3d-stream')
    const streamGeneration = ++streamGenerationRef.current

    function subscribeAll() {
      // Track cones: throttled state + worker decode with in-flight coalescing.
      let coneDecodeInFlight = false
      let conePendingBuffer: ArrayBuffer | null = null

      const postConeDecode = (buffer: ArrayBuffer) => {
        coneDecodeInFlight = true
        void decodeInWorker('fs_msgs/Track', buffer)
          .then((value) => {
            coneDecodeInFlight = false
            const buf = conePendingBuffer
            conePendingBuffer = null
            if (buf) {
              postConeDecode(buf)
              return
            }
            if (!mountedRef.current || streamGeneration !== streamGenerationRef.current) return
            const raw = value as Record<string, unknown>
            const nextCones = normalizeTrackCones(raw)
            if (nextCones.length > 0) {
              setConesBatched(() => nextCones)
            }
            const nextCenterline = extractCenterlinePoints(raw)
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
              // Live track changed; loadedTrackJson is stale (from a different track or old cache).
              // Drop so the optimizer uses the current live-derived track.
              setLoadedTrackJson(null)
            } else if (
              nextCenterline.length > 0 &&
              !centerlinesEqual(lastCenterlineRef.current, nextCenterline)
            ) {
              lastCenterlineRef.current = nextCenterline
              setCenterline(nextCenterline)
            }
          })
          .catch((err) => {
            console.warn('[3d-viz] CDR worker decode failed for fs_msgs/Track:', err)
            coneDecodeInFlight = false
            const buf = conePendingBuffer
            conePendingBuffer = null
            if (buf) postConeDecode(buf)
          })
      }

      const trackMeta = contract!.interfaces.topics[TRACK_TOPIC]
      if (!trackMeta) {
        console.warn('[3d-viz] Track topic not in contract interfaces:', TRACK_TOPIC)
      }
      if (trackMeta) {
        try {
          void scope
            .declare(`3d:${TRACK_TOPIC}`, trackMeta.zenohKeyExpr, (sample: Sample) => {
              if (!mountedRef.current || streamGeneration !== streamGenerationRef.current) return
              try {
                const bytes = sample.payload().toBytes()
                const buffer = (bytes.buffer as ArrayBuffer).slice(
                  bytes.byteOffset,
                  bytes.byteOffset + bytes.byteLength,
                )
                if (coneDecodeInFlight) {
                  // Overwrite pending; latest sample wins.
                  conePendingBuffer = buffer
                  return
                }
                postConeDecode(buffer)
              } catch {
                /* ignore */
              }
            })
            .catch(() => {})
        } catch {
          /* ignore */
        }
      }

      // Extra info (lap counter + knocked-cone counter): low-frequency, no throttle.
      const extraInfoMeta = contract!.interfaces.topics[EXTRA_INFO_TOPIC]
      if (extraInfoMeta) {
        try {
          const reader = getReader('fs_msgs/ExtraInfo')
          void scope
            .declare(`3d:${EXTRA_INFO_TOPIC}`, extraInfoMeta.zenohKeyExpr, (sample: Sample) => {
              if (!mountedRef.current || streamGeneration !== streamGenerationRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as Record<string, unknown>
                const { laps: nextLaps, dooCounter: nextDoo } = normalizeExtraInfo(value)
                // Transient junk frames carry laps = -1 (and a stale doo_counter of
                // 0). Both fields come from the same message, so skip the whole
                // frame when laps is invalid — otherwise the bogus 0 doo_counter
                // briefly zeroes the penalty and flickers the panel off and on.
                if (nextLaps >= 0) {
                  setLaps(nextLaps)
                  setDooCounter(nextDoo)
                }
              } catch {
                /* ignore */
              }
            })
            .catch(() => {})
        } catch {
          /* ignore */
        }
      }

      const loadedTrackKeyExpr = contractKeyExprs(contract!)?.loadedTrack
      if (loadedTrackKeyExpr) {
        try {
          const reader = getReader('std_msgs/String')
          void scope
            .declare(`3d:${LOADED_TRACK_TOPIC}`, loadedTrackKeyExpr, (sample: Sample) => {
              if (!mountedRef.current || streamGeneration !== streamGenerationRef.current) return
              try {
                const payload = sample.payload().toBytes()
                const value = reader.readMessage(payload) as { data?: string }
                if (value.data) {
                  applyStaticTrackJson(value.data)
                }
              } catch {
                /* ignore */
              }
            })
            .catch(() => {})
        } catch {
          /* ignore */
        }
      }

      // Simulation clock — drives LapTimer's pause-aware timing. Falls back to
      // contract.zenoh.topics when not present in interfaces.topics.
      const clockKeyExpr =
        contract!.interfaces.topics[CLOCK_TOPIC]?.zenohKeyExpr ??
        contract!.zenoh.topics[CLOCK_TOPIC]
      if (clockKeyExpr) {
        try {
          const reader = getReader('rosgraph_msgs/Clock')
          void scope
            .declare(`3d:${CLOCK_TOPIC}`, clockKeyExpr, (sample: Sample) => {
              if (!mountedRef.current || streamGeneration !== streamGenerationRef.current) return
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
            })
            .catch(() => {})
        } catch {
          /* ignore */
        }
      }
    }

    subscribeAll()

    return () => {
      scope.deactivate()
      deactivateStream()
    }
  }, [session, streamEnabled, contract, deactivateStream, applyStaticTrackJson, setConesBatched])

  // Compose the telemetry HUD snapshot at ~15 Hz from the odometry-derived core
  // plus the latest control command. Both sources are stable refs.
  useEffect(() => {
    if (!hasSession) return
    const id = setInterval(() => {
      const core = telemetryCoreRef.current
      if (!core) return
      const cmd = controlCmdRef.current
      setTelemetry({
        ...core,
        steeringNorm: cmd?.steering ?? null,
        throttle: cmd?.throttle ?? null,
        brake: cmd?.brake ?? null,
      })
    }, TELEMETRY_FLUSH_INTERVAL_MS)
    return () => clearInterval(id)
  }, [hasSession, telemetryCoreRef, controlCmdRef])

  // Persist live track to sessionStorage for reload during paused sim.
  useEffect(() => {
    if (cones.length === 0 || centerline.length === 0) return
    try {
      const payload = JSON.stringify({
        v: 1, // schema version
        cones,
        centerline,
        trackFingerprint,
        loadedTrackJson,
        carPose: carPoseRef.current,
      })
      if (payload === lastPersistedRef.current) return
      lastPersistedRef.current = payload
      window.sessionStorage.setItem(TRACK_STATE_STORAGE_KEY, payload)
    } catch (err) {
      void err
    }
  }, [cones, centerline, trackFingerprint, loadedTrackJson, carPoseRef])

  // Persist car pose to sessionStorage at ~2 Hz.
  useEffect(() => {
    if (!hasSession) return
    const id = setInterval(() => {
      const pose = carPoseRef.current
      if (pose) persistCachedCarPose(pose, lastCarPosePersistedAtRef)
    }, CAR_POSE_PERSIST_INTERVAL_MS)
    return () => clearInterval(id)
  }, [hasSession, carPoseRef])

  // Set on unmount only; dep-change reset would kill handlers on reconnect.
  useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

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
        serviceCallActiveRef={serviceCallActiveRef}
        bumpServiceCallTick={bumpServiceCallTick}
      >
        <ThreeDScene
          carPoseRef={carPoseRef}
          controlCmdRef={controlCmdRef}
          cones={cones}
          centerline={centerline}
          laps={laps}
          dooCounter={dooCounter}
          resetGeneration={resetGeneration}
          telemetry={telemetry}
          simTimeSecRef={simTimeSecRef}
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

interface LoadedTrackJson {
  x?: unknown
  y?: unknown
  color?: unknown
  centerline?: unknown
}

interface ParsedLoadedTrack {
  cones: ConeDatum[]
  centerline: Vec3[]
  fingerprint: string
}

const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 }

// Fast equality: compare length + endpoints to avoid full scans.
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
    if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') {
      continue
    }
    const z = typeof pos.z === 'number' ? pos.z : 0
    const startingPos = cone?.starting_location
    const hasStartingPos =
      startingPos &&
      typeof startingPos.x === 'number' &&
      typeof startingPos.y === 'number' &&
      typeof startingPos.z === 'number'
    const startingPosition: Vec3 = hasStartingPos
      ? { x: (startingPos as Vec3).x, y: (startingPos as Vec3).y, z: (startingPos as Vec3).z }
      : { x: pos.x, y: pos.y, z }
    // Cones can be knocked over; default to upright.
    const ori = cone?.pose?.orientation
    const orientation: Quat =
      ori &&
      typeof ori.x === 'number' &&
      typeof ori.y === 'number' &&
      typeof ori.z === 'number' &&
      typeof ori.w === 'number'
        ? { x: ori.x, y: ori.y, z: ori.z, w: ori.w }
        : IDENTITY_QUAT
    const color = typeof cone.color === 'number' ? cone.color : FS_CONE_COLOR_UNKNOWN
    result.push({
      position: { x: pos.x, y: pos.y, z } as Vec3,
      startingPosition,
      orientation,
      color,
    })
  }
  return result
}

function parseLoadedTrackJson(trackJson: string): ParsedLoadedTrack | null {
  try {
    const parsed = JSON.parse(trackJson) as LoadedTrackJson
    if (!Array.isArray(parsed.x) || !Array.isArray(parsed.y) || !Array.isArray(parsed.color)) {
      return null
    }
    if (!Array.isArray(parsed.centerline)) return null
    if (parsed.x.length !== parsed.y.length || parsed.x.length !== parsed.color.length) return null

    const cones: ConeDatum[] = []
    for (let i = 0; i < parsed.x.length; i++) {
      const x = parsed.x[i]
      const y = parsed.y[i]
      const color = parsed.color[i]
      if (
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        typeof color !== 'number' ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(color)
      ) {
        return null
      }
      const position = { x, y, z: 0 } as Vec3
      cones.push({
        position,
        startingPosition: position,
        orientation: IDENTITY_QUAT,
        color: normalizeLoadedTrackConeColor(color),
      })
    }

    const centerline: Vec3[] = []
    for (const point of parsed.centerline) {
      if (
        !Array.isArray(point) ||
        point.length < 2 ||
        typeof point[0] !== 'number' ||
        typeof point[1] !== 'number' ||
        !Number.isFinite(point[0]) ||
        !Number.isFinite(point[1])
      ) {
        return null
      }
      centerline.push({ x: point[0], y: point[1], z: 0 })
    }

    if (cones.length === 0 || centerline.length === 0) return null
    const fingerprint = createTrackFingerprint(centerline, toTrackFingerprintCones(cones))
    return { cones, centerline, fingerprint }
  } catch {
    return null
  }
}

function normalizeLoadedTrackConeColor(color: number): number {
  switch (Math.trunc(color)) {
    case 0:
      return FS_CONE_COLOR_BLUE
    case 1:
      return FS_CONE_COLOR_BLUE
    case 2:
      return FS_CONE_COLOR_YELLOW
    case 3:
      return FS_CONE_COLOR_ORANGE_SMALL
    case 4:
      return FS_CONE_COLOR_ORANGE_BIG
    default:
      return FS_CONE_COLOR_UNKNOWN
  }
}
