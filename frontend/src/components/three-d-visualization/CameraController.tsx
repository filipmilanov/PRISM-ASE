import { useState, useCallback, useRef, useImperativeHandle, forwardRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { enuPositionToThree, forwardDirectionInThree } from './coords'
import type { Pose3D } from '../../zenoh/types'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type CameraMode = 'free' | 'chase'

export interface CameraControllerHandle {
  mode: CameraMode
  toggle: () => void
}

interface CameraControllerProps {
  carPose: Pose3D | null
}

/** Chase camera offset behind the car (three.js coordinates). */
const CHASE_OFFSET_BEHIND = 8 // meters behind
const CHASE_OFFSET_UP = 4 // meters above

/** Smoothing factor for chase camera interpolation (lower = smoother/slower). */
const CHASE_LERP = 0.08

const _targetPos = new THREE.Vector3()
const _cameraPos = new THREE.Vector3()
const _lerpTargetPos = new THREE.Vector3()
const _lerpCameraPos = new THREE.Vector3()

export const CameraController = forwardRef<CameraControllerHandle, CameraControllerProps>(
  function CameraController({ carPose }, ref) {
    const [mode, setMode] = useState<CameraMode>('free')
    const controlsRef = useRef<OrbitControlsImpl>(null)
    const camera = useThree((s) => s.camera)
    const isChase = mode === 'chase'

    // Keep track of the chase camera's smoothed position between frames.
    const chaseStateRef = useRef<{
      cameraPos: THREE.Vector3
      target: THREE.Vector3
      initialized: boolean
    }>({
      cameraPos: new THREE.Vector3(50, 30, 50),
      target: new THREE.Vector3(0, 0, 0),
      initialized: false,
    })

    const toggle = useCallback(() => {
      setMode((prev) => {
        const next: CameraMode = prev === 'free' ? 'chase' : 'free'

        if (next === 'chase') {
          // When switching to chase, seed the smoothed position from the
          // current camera state so the transition is seamless.
          const cs = chaseStateRef.current
          cs.cameraPos.copy(camera.position)
          if (controlsRef.current) {
            cs.target.copy(controlsRef.current.target)
          } else {
            cs.target.set(0, 0, 0)
          }
          cs.initialized = true
        } else if (next === 'free') {
          // When switching to free, re-enable OrbitControls and set
          // its target to the car's position (or origin).
          if (controlsRef.current && carPose) {
            const carPos = enuPositionToThree(carPose.position)
            controlsRef.current.target.copy(carPos)
            controlsRef.current.update()
          }
        }

        return next
      })
    }, [camera, carPose])

    useImperativeHandle(ref, () => ({ mode, toggle }), [mode, toggle])

    useFrame(() => {
      const ctrl = controlsRef.current
      if (!ctrl) return

      // Free mode: OrbitControls processes user input.
      // Chase mode: camera is driven by code, user input is ignored.
      ctrl.enabled = !isChase

      if (isChase && carPose) {
        const cs = chaseStateRef.current

        // Compute the desired camera position: behind the car + above.
        const carPos = enuPositionToThree(carPose.position)
        const forward = forwardDirectionInThree(carPose.orientation)

        // Target look-at point: slightly ahead of the car.
        _targetPos.copy(carPos).addScaledVector(forward, 5)

        // Camera position: behind the car (opposite forward) + up.
        _cameraPos.copy(carPos).addScaledVector(forward, -CHASE_OFFSET_BEHIND)
        _cameraPos.y += CHASE_OFFSET_UP

        // Smoothly interpolate.
        if (cs.initialized) {
          _lerpCameraPos.lerpVectors(cs.cameraPos, _cameraPos, CHASE_LERP)
          _lerpTargetPos.lerpVectors(cs.target, _targetPos, CHASE_LERP)
        } else {
          _lerpCameraPos.copy(_cameraPos)
          _lerpTargetPos.copy(_targetPos)
          cs.initialized = true
        }

        cs.cameraPos.copy(_lerpCameraPos)
        cs.target.copy(_lerpTargetPos)

        // Drive the three.js camera directly.
        camera.position.copy(cs.cameraPos)
        ctrl.target.copy(cs.target)
      }
      ctrl.update()
    })

    return (
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={2}
        maxDistance={300}
        maxPolarAngle={Math.PI / 2 + 0.3} // allow slight below-horizon
      />
    )
  },
)
