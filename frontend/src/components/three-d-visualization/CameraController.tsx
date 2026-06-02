import { useState, useCallback, useRef, useImperativeHandle, forwardRef, useEffect } from 'react'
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

const CHASE_OFFSET_BEHIND = 8 // meters
const CHASE_OFFSET_UP = 4 // meters
const CHASE_LERP = 0.08

const MOUSE_SENSITIVITY = 0.005 // radians per CSS pixel
const SCROLL_SENSITIVITY = 0.001 // multiplier per deltaY unit
const DISTANCE_SCALE_MIN = 0.2
const DISTANCE_SCALE_MAX = 5.0
// phi offsets the default elevation angle (≈26.6°). phi<0 → lower, phi>0 → higher.
// Clamped so the camera stays between ground level and directly overhead.
const PHI_MIN = -Math.atan2(CHASE_OFFSET_UP, CHASE_OFFSET_BEHIND)
const PHI_MAX = Math.PI / 2 - Math.atan2(CHASE_OFFSET_UP, CHASE_OFFSET_BEHIND)

const _targetPos = new THREE.Vector3()
const _cameraPos = new THREE.Vector3()
const _lerpTargetPos = new THREE.Vector3()
const _lerpCameraPos = new THREE.Vector3()

// Reusable temp vectors.
const _fwdLocal = new THREE.Vector3()

export const CameraController = forwardRef<CameraControllerHandle, CameraControllerProps>(
  function CameraController({ carPose }, ref) {
    const [mode, setMode] = useState<CameraMode>('chase')
    const controlsRef = useRef<OrbitControlsImpl>(null)
    const { camera, gl } = useThree((s) => ({ camera: s.camera, gl: s.gl }))
    const isChase = mode === 'chase'

    // Smoothed chase-camera position across frames.
    const chaseStateRef = useRef<{
      cameraPos: THREE.Vector3
      target: THREE.Vector3
      initialized: boolean
    }>({
      cameraPos: new THREE.Vector3(50, 30, 50),
      target: new THREE.Vector3(0, 0, 0),
      initialized: false,
    })

    // User mouse adjustments (drag to orbit, scroll to zoom).
    const mouseStateRef = useRef({
      isDragging: false,
      lastX: 0,
      lastY: 0,
      theta: 0,
      phi: 0,
      distanceScale: 1.0,
    })

    // Avoid stale closure in event handlers.
    const isChaseRef = useRef(isChase)
    useEffect(() => {
      isChaseRef.current = isChase
    })

    const toggle = useCallback(() => {
      setMode((prev) => {
        const next: CameraMode = prev === 'free' ? 'chase' : 'free'

        if (next === 'chase') {
          // Seed from current camera for a seamless transition.
          const cs = chaseStateRef.current
          cs.cameraPos.copy(camera.position)
          if (controlsRef.current) {
            cs.target.copy(controlsRef.current.target)
          } else {
            cs.target.set(0, 0, 0)
          }
          cs.initialized = true
        } else if (next === 'free') {
          // Reset mouse adjustments.
          mouseStateRef.current.theta = 0
          mouseStateRef.current.phi = 0
          mouseStateRef.current.distanceScale = 1.0
          mouseStateRef.current.isDragging = false

          // Point OrbitControls at the car.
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

    // Canvas pointer/wheel listeners active only in chase mode.
    useEffect(() => {
      const canvas = gl.domElement
      if (!isChase) return

      const onPointerDown = (e: PointerEvent) => {
        if (!isChaseRef.current) return
        mouseStateRef.current.isDragging = true
        mouseStateRef.current.lastX = e.clientX
        mouseStateRef.current.lastY = e.clientY
        canvas.setPointerCapture(e.pointerId)
      }

      const onPointerMove = (e: PointerEvent) => {
        const m = mouseStateRef.current
        if (!m.isDragging) return
        const dx = e.clientX - m.lastX
        const dy = e.clientY - m.lastY
        m.lastX = e.clientX
        m.lastY = e.clientY
        m.theta -= dx * MOUSE_SENSITIVITY
        m.phi += dy * MOUSE_SENSITIVITY
        if (m.phi < PHI_MIN) m.phi = PHI_MIN
        if (m.phi > PHI_MAX) m.phi = PHI_MAX
      }

      const releasePointer = (e: PointerEvent) => {
        mouseStateRef.current.isDragging = false
        canvas.releasePointerCapture(e.pointerId)
      }

      const onWheel = (e: WheelEvent) => {
        if (!isChaseRef.current) return
        e.preventDefault()
        const m = mouseStateRef.current
        m.distanceScale *= 1 + e.deltaY * SCROLL_SENSITIVITY
        if (m.distanceScale < DISTANCE_SCALE_MIN) m.distanceScale = DISTANCE_SCALE_MIN
        if (m.distanceScale > DISTANCE_SCALE_MAX) m.distanceScale = DISTANCE_SCALE_MAX
      }

      canvas.addEventListener('pointerdown', onPointerDown)
      canvas.addEventListener('pointermove', onPointerMove)
      canvas.addEventListener('pointerup', releasePointer)
      canvas.addEventListener('pointercancel', releasePointer)
      canvas.addEventListener('wheel', onWheel, { passive: false })

      return () => {
        canvas.removeEventListener('pointerdown', onPointerDown)
        canvas.removeEventListener('pointermove', onPointerMove)
        canvas.removeEventListener('pointerup', releasePointer)
        canvas.removeEventListener('pointercancel', releasePointer)
        canvas.removeEventListener('wheel', onWheel)
      }
    }, [isChase, gl])

    useFrame(() => {
      const ctrl = controlsRef.current
      if (!ctrl) return

      ctrl.enabled = !isChase

      if (isChase && carPose) {
        const cs = chaseStateRef.current

        const carPos = enuPositionToThree(carPose.position)
        const forward = forwardDirectionInThree(carPose.orientation)

        // Camera looks at the car.
        _targetPos.copy(carPos)

        // Default position: behind and above the car.
        _cameraPos.copy(carPos).addScaledVector(forward, -CHASE_OFFSET_BEHIND)
        _cameraPos.y += CHASE_OFFSET_UP

        // Apply user spherical adjustments (theta, phi, distanceScale).
        const m = mouseStateRef.current
        if (m.theta !== 0 || m.phi !== 0 || m.distanceScale !== 1.0) {
          _fwdLocal.copy(forward)
          _fwdLocal.y = 0
          if (_fwdLocal.length() > 0.001) {
            _fwdLocal.normalize()

            const baseDist = Math.sqrt(
              CHASE_OFFSET_BEHIND * CHASE_OFFSET_BEHIND +
                CHASE_OFFSET_UP * CHASE_OFFSET_UP,
            )
            const baseElevation = Math.atan2(CHASE_OFFSET_UP, CHASE_OFFSET_BEHIND)

            const dist = baseDist * m.distanceScale
            let elevation = baseElevation + m.phi
            // Ground level … bird's-eye.
            if (elevation < 0) elevation = 0
            if (elevation > Math.PI / 2) elevation = Math.PI / 2

            const horizontalDist = dist * Math.cos(elevation)
            const verticalOffset = dist * Math.sin(elevation)

            // Rotate the behind-direction around world Y by theta.
            const cosT = Math.cos(m.theta)
            const sinT = Math.sin(m.theta)
            const hx = -_fwdLocal.x * cosT - _fwdLocal.z * sinT
            const hz = _fwdLocal.x * sinT - _fwdLocal.z * cosT

            _cameraPos.set(
              carPos.x + hx * horizontalDist,
              carPos.y + verticalOffset,
              carPos.z + hz * horizontalDist,
            )
          }
        }

        // Lerp toward the target for smooth following.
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
