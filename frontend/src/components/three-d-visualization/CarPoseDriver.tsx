import { memo } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { CarRenderPose } from './carRenderPose'
import type { Pose3D } from '../../zenoh/types'

// Exponential smoothing rate (1/s). Higher = snappier and closer to the raw
// signal (more responsive, less smoothing); lower = smoother but the rendered
// pose trails the true pose more. ~20 gives a ~50 ms time constant: enough to
// absorb network arrival jitter while staying visually locked to the car.
const SMOOTH_RATE = 20

// Above this per-frame jump (meters) we snap instead of lerp, so a reset /
// teleport to the track start doesn't render as a fast slide across the map.
// Well above any real one-frame motion (~0.5 m at 30 m/s & 60 fps).
const SNAP_DIST_SQ = 5 * 5

// Clamp dt so a long stall (tab backgrounded, GC pause) can't apply one huge
// smoothing step that overshoots.
const MAX_DT = 0.1

// Below this per-frame movement (meters²) the exponential smoothing has
// converged and we stop invalidating, letting frameloop="demand" pause
// the render loop (e.g., sim disconnected or car parked).
const SETTLE_EPSILON_SQ = 1e-10

// The decoder yields position (0,0,0) + identity orientation for an empty or
// warm-up odometry message (see normalizeOdometry). Treated as "not positioned
// yet" so the car isn't shown at the world origin for a frame before the first
// real pose snaps it to the track start. Real sim poses never land exactly here.
function isUnsetPose(p: Pose3D): boolean {
  const { position: pos, orientation: q } = p
  return (
    pos.x === 0 && pos.y === 0 && pos.z === 0 && q.x === 0 && q.y === 0 && q.z === 0 && q.w === 1
  )
}

interface CarPoseDriverProps {
  /** Raw latest odometry pose (ENU), written by the network handler. */
  sourceRef: MutableRefObject<Pose3D | null>
  /** Shared smoothed render pose (three.js space), consumed by car + camera. */
  renderRef: MutableRefObject<CarRenderPose>
}

// Module-level temporaries — one driver instance, so reuse is safe.
const _tmpPos = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _prevPos = new THREE.Vector3()

/**
 * Drives the shared smoothed car render pose. Odometry arrives at ~250 Hz but
 * over the network it lands in uneven bursts; snapping the car and camera
 * straight to the latest sample each frame turns that timing jitter into
 * visible stutter — most noticeable in chase mode, where the whole scene shakes
 * with the camera. This damps the rendered pose toward the latest sample with a
 * frame-rate-independent exponential filter, decoupling render motion from
 * network arrival.
 *
 * Renders nothing. Must be the first useFrame in the tree (mounted before the
 * car and the camera) so they read the freshly updated pose in the same frame.
 */
export const CarPoseDriver = memo(function CarPoseDriver({
  sourceRef,
  renderRef,
}: CarPoseDriverProps) {
  const { invalidate } = useThree()
  useFrame((_state, dt) => {
    const src = sourceRef.current
    const r = renderRef.current
    if (!src) {
      r.valid = false
      return
    }
    if (isUnsetPose(src)) {
      return
    }
    enuPositionToThreeInto(src.position, _tmpPos)
    enuQuatToThreeInto(src.orientation, _tmpQuat)

    _prevPos.copy(r.position)

    if (!r.valid || _tmpPos.distanceToSquared(r.position) > SNAP_DIST_SQ) {
      r.position.copy(_tmpPos)
      r.quaternion.copy(_tmpQuat)
      r.valid = true
    } else {
      const a = 1 - Math.exp(-SMOOTH_RATE * Math.min(dt, MAX_DT))
      r.position.lerp(_tmpPos, a)
      r.quaternion.slerp(_tmpQuat, a)
    }

    // Only keep the loop alive while the pose is actually moving.
    // When smoothing converges (car parked / sim disconnected) the
    // render loop stops, saving GPU. New Zenoh data restarts it via
    // useZenohChannel.onUpdate -> InvalidateBridge.
    if (r.valid && r.position.distanceToSquared(_prevPos) > SETTLE_EPSILON_SQ) {
      invalidate()
    }
  })

  return null
})
