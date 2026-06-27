import { useState, useEffect, useRef, memo } from 'react'
import type { MutableRefObject, Ref } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useSimStatus } from '../../context/useZenohSession'
import { addFrameCallback } from '../../lib/sharedRaf'

const CONE_PENALTY_SEC = 2

interface LapTimerProps {
  /** Raw laps float from extra_info: integer part = completed laps,
   *  fractional part = progress within the current lap. -1 when no data. */
  laps: number
  /** Cumulative count of cones knocked down (Down Or Out) since sim start. */
  dooCounter: number
  /** Simulation clock in seconds, updated on every /clock message. */
  simTimeSecRef: MutableRefObject<number>
  /** Increment to trigger an immediate full reset (e.g. on sim reset button press). */
  resetKey?: number
}

function formatTime(seconds: number): string {
  // Round to tenths first so a value like 59.96 renders as "1:00.0" instead of
  // rolling over to "0:60.0".
  const rounded = Math.round(seconds * 10) / 10
  const m = Math.floor(rounded / 60)
  const s = rounded - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

const PILL_SX = {
  display: 'flex',
  alignItems: 'center',
  bgcolor: 'rgba(20,20,20,0.82)',
  backdropFilter: 'blur(6px)',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: '999px',
  px: 2,
  py: 0.75,
  userSelect: 'none',
} as const

const DIVIDER_SX = {
  width: '1px',
  height: 20,
  bgcolor: 'rgba(255,255,255,0.1)',
  mx: 1.5,
  flexShrink: 0,
} as const

function Field({
  label,
  value,
  accent = false,
  dim = false,
  valueRef,
}: {
  label: string
  value: string
  accent?: boolean
  dim?: boolean
  /** Imperative DOM ref for per-frame value updates. */
  valueRef?: Ref<HTMLSpanElement>
}) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 68 }}>
      <Typography
        variant="caption"
        sx={{
          color: 'grey.600',
          fontSize: '0.5rem',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          lineHeight: 1.2,
        }}
      >
        {label}
      </Typography>
      <Typography
        ref={valueRef}
        variant="caption"
        sx={{
          color: accent ? 'primary.main' : dim ? 'grey.600' : 'grey.200',
          fontSize: '0.8rem',
          fontFamily: 'monospace',
          fontWeight: 600,
          lineHeight: 1.4,
          letterSpacing: '0.04em',
        }}
      >
        {value}
      </Typography>
    </Box>
  )
}

export const LapTimer = memo(function LapTimer({
  laps,
  dooCounter,
  simTimeSecRef,
  resetKey,
}: LapTimerProps) {
  const simStatus = useSimStatus()
  // Only freeze when we know for certain the sim is paused.
  const isPaused = simStatus?.paused === true

  // Sim-clock seconds accumulated in this lap before the current running period.
  const simAccumulatedRef = useRef(0)
  // Sim-clock value when the current running period started; null when paused / not started.
  const simRunStartRef = useRef<number | null>(null)
  // True once the first valid laps sample is received.
  const timingActiveRef = useRef(false)
  // Last seen floor (−2 = uninitialised).
  const prevFloorRef = useRef(-2)
  // Ref mirror of isPaused so the RAF tick and startLap() always read the current value.
  const isPausedRef = useRef(isPaused)
  isPausedRef.current = isPaused
  // Ref mirror of dooCounter so resetKey effect can read current value without adding it to deps.
  const dooCounterRef = useRef(dooCounter)
  dooCounterRef.current = dooCounter
  // dooCounter baseline: subtracted to get the effective count since last reset.
  const dooBaseRef = useRef(0)

  // Current/Total change every frame. Values held in refs, written to the
  // DOM imperatively. React re-renders only on lap completion, pause, reset.
  const currentSecRef = useRef(0)
  const currentValueRef = useRef<HTMLSpanElement>(null)
  const totalValueRef = useRef<HTMLSpanElement>(null)
  // Mirror of the completed-laps sum so the rAF tick can compute "Total" without React state.
  const completedSumRef = useRef(0)
  const [completedTimes, setCompletedTimes] = useState<number[]>([])
  // Tracks whether timing has ever started since the last reset; drives lap number display.
  const [hasStarted, setHasStarted] = useState(false)

  /** Elapsed sim-clock seconds in the current lap at this instant. */
  function getElapsedSec(): number {
    const start = simRunStartRef.current
    return simAccumulatedRef.current + (start !== null ? simTimeSecRef.current - start : 0)
  }

  /** Begin a new lap: zero accumulators, start clock if not paused. */
  function startLap() {
    simAccumulatedRef.current = 0
    simRunStartRef.current = isPausedRef.current ? null : simTimeSecRef.current
    timingActiveRef.current = true
    setHasStarted(true)
  }

  // Immediate full reset when the sim reset button is confirmed.
  useEffect(() => {
    if (resetKey === undefined || resetKey === 0) return
    simAccumulatedRef.current = 0
    simRunStartRef.current = null
    timingActiveRef.current = false
    prevFloorRef.current = -2
    dooBaseRef.current = dooCounterRef.current
    currentSecRef.current = 0
    setCompletedTimes([])
    setHasStarted(false)
    // dooCounterRef is a stable ref — intentionally omitted from deps.
  }, [resetKey])

  // Detect lap crossings and resets from the laps float.
  useEffect(() => {
    if (laps < 0) {
      simAccumulatedRef.current = 0
      simRunStartRef.current = null
      timingActiveRef.current = false
      prevFloorRef.current = -2
      currentSecRef.current = 0
      setCompletedTimes([])
      setHasStarted(false)
      return
    }

    const floor = Math.floor(laps)
    const prev = prevFloorRef.current

    if (prev === -2) {
      // Sync baseline so start-finish cones knocked during AirSim loadTrack
      // don't appear as a penalty for the first lap.
      dooBaseRef.current = dooCounterRef.current
      startLap()
      prevFloorRef.current = floor
      return
    }

    if (floor < prev) {
      currentSecRef.current = 0
      setCompletedTimes([])
      startLap()
      prevFloorRef.current = floor
      return
    }

    if (floor > prev) {
      const elapsed = getElapsedSec()
      setCompletedTimes((t) => [...t, elapsed])
      simAccumulatedRef.current = 0
      simRunStartRef.current = simTimeSecRef.current
      prevFloorRef.current = floor
    }
    // simTimeSecRef is a stable ref — intentionally omitted from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laps])

  // Freeze / resume the accumulator when simStatus.paused changes.
  // FSDS publishes /clock even while paused, so we cannot rely on the clock
  // stopping — we must use the status topic as the authoritative pause signal.
  useEffect(() => {
    if (!timingActiveRef.current) return

    if (isPaused) {
      if (simRunStartRef.current !== null) {
        simAccumulatedRef.current += simTimeSecRef.current - simRunStartRef.current
        simRunStartRef.current = null
      }
    } else {
      if (simRunStartRef.current === null) {
        simRunStartRef.current = simTimeSecRef.current
      }
    }
    // simTimeSecRef is a stable ref — intentionally omitted from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused])

  // Update the display every frame via DOM writes.
  useEffect(() => {
    const tick = () => {
      if (timingActiveRef.current) {
        const sec = getElapsedSec()
        currentSecRef.current = sec
        if (currentValueRef.current) currentValueRef.current.textContent = formatTime(sec)
        if (totalValueRef.current) {
          totalValueRef.current.textContent = formatTime(completedSumRef.current + sec)
        }
      }
    }
    // Use the shared app-wide rAF loop, not a private one.
    return addFrameCallback(tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lapNumber = hasStarted && laps >= 0 ? Math.floor(laps) + 1 : null
  const hasData = hasStarted && laps >= 0
  const lastSec = completedTimes.length > 0 ? completedTimes[completedTimes.length - 1] : null
  const bestSec = completedTimes.length > 0 ? Math.min(...completedTimes) : null
  const completedSum = completedTimes.reduce((sum, t) => sum + t, 0)
  // Keep the rAF tick's view of the completed-laps sum current.
  completedSumRef.current = completedSum
  // Initial render values; the rAF tick overwrites these two digits each frame.
  const currentSec = currentSecRef.current
  const totalSec = completedSum + currentSec

  const effectiveDooCount = Math.max(0, dooCounter - dooBaseRef.current)
  const totalPenaltySec = effectiveDooCount * CONE_PENALTY_SEC

  return (
    <Box
      sx={{
        position: 'absolute',
        bottom: 'var(--prism-overlay-panel-gap)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 'var(--prism-overlay-panel-z-index)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 0.75,
      }}
    >
      {hasData && effectiveDooCount > 0 && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            bgcolor: 'rgba(20,20,20,0.82)',
            backdropFilter: 'blur(6px)',
            border: '1px solid rgba(255,100,50,0.3)',
            borderRadius: '999px',
            px: 1.5,
            py: 0.5,
            userSelect: 'none',
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: 'error.light',
              fontSize: '0.7rem',
              fontFamily: 'monospace',
              fontWeight: 700,
              letterSpacing: '0.04em',
            }}
          >
            {`+${formatTime(totalPenaltySec)}`}
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: 'grey.500',
              fontSize: '0.6rem',
              letterSpacing: '0.04em',
            }}
          >
            {`(${effectiveDooCount} cone${effectiveDooCount !== 1 ? 's' : ''})`}
          </Typography>
        </Box>
      )}
      <Box sx={PILL_SX}>
        <Field label="Lap" value={lapNumber !== null ? String(lapNumber) : '—'} dim={!hasData} />
        <Box sx={DIVIDER_SX} />
        <Field
          label="Current"
          value={hasData ? formatTime(currentSec) : '—'}
          dim={!hasData}
          valueRef={currentValueRef}
        />
        <Box sx={DIVIDER_SX} />
        <Field
          label="Last"
          value={lastSec !== null ? formatTime(lastSec) : '—'}
          dim={lastSec === null}
        />
        <Box sx={DIVIDER_SX} />
        <Field
          label="Best"
          value={bestSec !== null ? formatTime(bestSec) : '—'}
          accent={bestSec !== null}
        />
        <Box sx={DIVIDER_SX} />
        <Field
          label="Total"
          value={hasData ? formatTime(totalSec) : '—'}
          dim={!hasData}
          valueRef={totalValueRef}
        />
      </Box>
    </Box>
  )
})
