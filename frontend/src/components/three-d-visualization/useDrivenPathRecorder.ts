import { useRef, memo } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import type { CarRenderPose } from './carRenderPose'
import { DRIVEN_PATH_MIN_SAMPLE_DISTANCE_M } from '../../constants'

const COMPACT_DISCARDED_SAMPLE_THRESHOLD = 256

/**
 * Safety cap: maximum active samples in the buffer.  At ~60 fps this gives
 * ~100 s of driving — well over one lap — before the fallback trim kicks in.
 * Prevents unbounded growth when {@link trimByProgress} is gated (e.g. laps < 0).
 */
const MAX_ACTIVE_SAMPLES = 6000

export interface DrivenPathSample {
  x: number
  y: number
  z: number
  /** Lap progress (e.g. 3.7 = lap 3 at 70%). */
  lapsKey: number
}

export interface DrivenPathBuffer {
  samples: DrivenPathSample[]
  startIndex: number
  version: number
}

export function createDrivenPathBuffer(): DrivenPathBuffer {
  return { samples: [], startIndex: 0, version: 0 }
}

interface DrivenPathRecorderProps {
  carRenderPoseRef: MutableRefObject<CarRenderPose>
  bufferRef: MutableRefObject<DrivenPathBuffer>
  laps: number
  resetGeneration: number
  enabled: boolean
}

export const DrivenPathRecorder = memo(function DrivenPathRecorder({
  carRenderPoseRef,
  bufferRef,
  laps,
  resetGeneration,
  enabled,
}: DrivenPathRecorderProps) {
  const prevEnabledRef = useRef(false)
  const prevValidRef = useRef(false)
  const prevResetGenerationRef = useRef(resetGeneration)

  useFrame(() => {
    const buf = bufferRef.current
    const pose = carRenderPoseRef.current

    if (resetGeneration !== prevResetGenerationRef.current) {
      prevResetGenerationRef.current = resetGeneration
      prevValidRef.current = false
      clearBuffer(buf)
      return
    }

    const wasEnabled = prevEnabledRef.current
    const wasValid = prevValidRef.current
    prevEnabledRef.current = enabled
    prevValidRef.current = pose.valid

    if (!enabled) {
      if (wasEnabled) clearBuffer(buf)
      return
    }

    const risingEdge = !wasEnabled || (!wasValid && pose.valid)

    if (!pose.valid) {
      if (wasValid) clearBuffer(buf)
      return
    }

    if (risingEdge) {
      clearBuffer(buf)
    }

    const pos = pose.position
    const activeSampleCount = getActiveSampleCount(buf)
    if (activeSampleCount === 0) {
      buf.samples.push({ x: pos.x, y: pos.y, z: pos.z, lapsKey: laps })
      buf.version++
      return
    }

    const last = buf.samples[buf.samples.length - 1]
    const manhattan = Math.abs(pos.x - last.x) + Math.abs(pos.z - last.z)
    if (manhattan < DRIVEN_PATH_MIN_SAMPLE_DISTANCE_M) {
      if (laps >= 0) trimByProgress(buf, laps)
      return
    }

    buf.samples.push({ x: pos.x, y: pos.y, z: pos.z, lapsKey: laps })
    if (laps >= 0) trimByProgress(buf, laps)
    trimByCount(buf)
    buf.version++
  })

  return null
})

function clearBuffer(buf: DrivenPathBuffer): void {
  if (buf.samples.length === 0 && buf.startIndex === 0) return
  buf.samples = []
  buf.startIndex = 0
  buf.version++
}

function getActiveSampleCount(buf: DrivenPathBuffer): number {
  return buf.samples.length - buf.startIndex
}

function trimByProgress(buf: DrivenPathBuffer, currentLaps: number): void {
  const minKey = currentLaps - 1.0
  const { samples } = buf
  let trimTo = buf.startIndex
  for (let i = buf.startIndex; i < samples.length; i++) {
    if (samples[i].lapsKey >= minKey) {
      trimTo = i
      break
    }
    trimTo = i + 1
  }
  if (trimTo > buf.startIndex) {
    buf.startIndex = trimTo
    buf.version++
    compactDiscardedSamples(buf)
  }
}

/** Fallback trim: keep at most {@link MAX_ACTIVE_SAMPLES} active samples. */
function trimByCount(buf: DrivenPathBuffer): void {
  const excess = getActiveSampleCount(buf) - MAX_ACTIVE_SAMPLES
  if (excess <= 0) return
  buf.startIndex += excess
  buf.version++
  compactDiscardedSamples(buf)
}

function compactDiscardedSamples(buf: DrivenPathBuffer): void {
  if (
    buf.startIndex < COMPACT_DISCARDED_SAMPLE_THRESHOLD &&
    buf.startIndex <= buf.samples.length / 2
  ) {
    return
  }
  buf.samples = buf.samples.slice(buf.startIndex)
  buf.startIndex = 0
}
