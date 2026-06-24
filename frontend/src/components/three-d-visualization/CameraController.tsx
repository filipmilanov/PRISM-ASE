import {
  useState,
  useCallback,
  useRef,
  useImperativeHandle,
  forwardRef,
  useEffect,
  useLayoutEffect,
} from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { DEFAULT_CAMERA_POSITION } from '../../constants'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { enuPositionToThree, forwardDirectionInThree } from './coords'
import { computeTrackBordersInThree } from './trackBorders'
import type { Pose3D, Vec3 } from '../../zenoh/types'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type CameraMode = 'free' | 'chase'

const DEFAULT_ELEVATION_DEG = 45
/** Fraction of the viewport reserved as margin (per side). 0.025 = 2.5 %, so 5 % total. */
const VIEW_MARGIN_FRACTION = 0.025

export interface CameraControllerHandle {
  mode: CameraMode
  toggle: () => void
  /** True if OrbitControls started a drag during the current pointer press. */
  readonly wasDragging: boolean
  /** Reset wasDragging. Must be called after processing each mouseup. */
  clearDrag: () => void
  /**
   * Position the camera at DEFAULT_ELEVATION_DEG to frame the track outline plus
   * buffer (centerline ± FIT_OUTLINE_BUFFER_FACTOR · halfWidth). halfWidth = 0
   * frames the centerline only.
   */
  fitTrackInView: (centerline: Vec3[], halfWidth: number) => void
}

interface CameraControllerProps {
  /** Live car pose; read each frame so 250 Hz odometry never re-renders React. */
  carPoseRef: MutableRefObject<Pose3D | null>
  /** When false (editor mode), the chase camera ignores the pose. */
  active?: boolean
  /** When set, locks the camera to this mode (toggle becomes a no-op). */
  forceMode?: CameraMode
  /** When true, disables OrbitControls (e.g. while hovering inside the track). */
  orbitDisabled?: boolean
  /** Called when the camera mode changes. */
  onModeChange?: (mode: CameraMode) => void
  /** Track centerline for initial auto-fit (called once when data arrives). */
  centerline?: Vec3[]
  /** Track half-width for initial auto-fit. */
  halfWidth?: number
}

const CHASE_OFFSET_BEHIND = 8 // meters
const CHASE_OFFSET_UP = 4 // meters
// Chase smoothing as an exponential-decay rate (1/s), applied frame-rate
// independently via 1 - exp(-rate · dt). Higher = tighter follow.
// ~14/s settles in ~0.2-0.3 s.
const CHASE_RESPONSIVENESS = 14
const FREE_RESTORE_LERP = 0.12

const MOUSE_SENSITIVITY = 0.005 // radians per CSS pixel
const SCROLL_SENSITIVITY = 0.001 // multiplier per deltaY unit
const DISTANCE_SCALE_MIN = 0.2
const DISTANCE_SCALE_MAX = 5.0
// phi offsets the default elevation angle (≈26.6°). phi<0 → lower, phi>0 → higher.
// Clamped so the camera stays between ground level and directly overhead.
const PHI_MIN = -Math.atan2(CHASE_OFFSET_UP, CHASE_OFFSET_BEHIND)
const PHI_MAX = Math.PI / 2 - Math.atan2(CHASE_OFFSET_UP, CHASE_OFFSET_BEHIND)

// OrbitControls distance limits, shared between the auto-framing solver's
// distance clamp and the <OrbitControls> props below.
const ORBIT_MIN_DISTANCE = 2 // meters
const ORBIT_MAX_DISTANCE = 300 // meters

// fitTrackInView auto-framing solver (damped Gauss-Newton) tuning.
const FIT_MIN_TRACK_RADIUS = 1e-6 // degenerate-track guard (meters)
const FIT_CONVERGENCE_TOL = 5e-4 // stop when the NDC residual ∞-norm drops below this
const FIT_MAX_ITERATIONS = 10 // Newton iterations
const FIT_MAX_LINE_SEARCH_STEPS = 20 // step halvings per iteration
const FIT_FD_REL_STEP = 1e-3 // finite-difference step, relative to each unknown's scale
const FIT_FD_ABS_STEP = 1e-4 // finite-difference step, absolute floor
const FIT_JACOBIAN_MIN_DET = 1e-12 // |det(J)| below which the Newton step is skipped
// Framing offset from the centerline, in units of half-width: 1·halfWidth
// border + 1·halfWidth buffer = 2·halfWidth.
const FIT_OUTLINE_BUFFER_FACTOR = 2

const _targetPos = new THREE.Vector3()
const _cameraPos = new THREE.Vector3()
const _lerpTargetPos = new THREE.Vector3()
const _lerpCameraPos = new THREE.Vector3()

// Reusable temp vectors.
const _fwdLocal = new THREE.Vector3()

export const CameraController = forwardRef<CameraControllerHandle, CameraControllerProps>(
  function CameraController(
    {
      carPoseRef,
      active = true,
      forceMode,
      orbitDisabled = false,
      onModeChange,
      centerline,
      halfWidth,
    },
    ref,
  ) {
    const [internalMode, setInternalMode] = useState<CameraMode>('free')
    const controlsRef = useRef<OrbitControlsImpl>(null)
    const { camera, gl } = useThree((s) => ({ camera: s.camera, gl: s.gl }))

    const mode = forceMode ?? internalMode
    const isChase = mode === 'chase'

    // Notify parent of mode changes.
    const onModeChangeRef = useRef(onModeChange)
    useEffect(() => {
      onModeChangeRef.current = onModeChange
    })
    useEffect(() => {
      onModeChangeRef.current?.(mode)
    }, [mode])

    // Smoothed chase-camera position across frames.
    const chaseStateRef = useRef<{
      cameraPos: THREE.Vector3
      target: THREE.Vector3
      initialized: boolean
    }>({
      cameraPos: new THREE.Vector3(...DEFAULT_CAMERA_POSITION),
      target: new THREE.Vector3(0, 0, 0),
      initialized: false,
    })

    // Saved free-camera state, restored when switching back from chase.
    const savedFreeCameraRef = useRef<{
      cameraPos: THREE.Vector3
      target: THREE.Vector3
      saved: boolean
    }>({
      cameraPos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      saved: false,
    })

    // Animated transition from chase back to the saved free-camera view.
    const freeRestoreRef = useRef<{
      active: boolean
      fromPos: THREE.Vector3
      fromTarget: THREE.Vector3
      toPos: THREE.Vector3
      toTarget: THREE.Vector3
      currentPos: THREE.Vector3
      currentTarget: THREE.Vector3
    }>({
      active: false,
      fromPos: new THREE.Vector3(),
      fromTarget: new THREE.Vector3(),
      toPos: new THREE.Vector3(),
      toTarget: new THREE.Vector3(),
      currentPos: new THREE.Vector3(),
      currentTarget: new THREE.Vector3(),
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

    // Handle forced mode transitions (viewer ↔ editor).
    const prevForceRef = useRef(forceMode)
    useEffect(() => {
      const prev = prevForceRef.current
      prevForceRef.current = forceMode

      if (prev !== 'free' && forceMode === 'free') {
        // Transitioning into forced-free (editor mode). Switch out of chase
        // without moving the camera: preserve the current position, orientation
        // and orbit target so toggling Viewer↔Editor never transforms the view.
        // (Resetting the chase-only mouse offsets is inert in free mode.)
        mouseStateRef.current.theta = 0
        mouseStateRef.current.phi = 0
        mouseStateRef.current.distanceScale = 1.0
        mouseStateRef.current.isDragging = false

        // Re-derive OrbitControls' internal spherical from the unchanged
        // camera/target (no-op visually; chase may have bypassed it).
        controlsRef.current?.update()

        setInternalMode('free')
      }
    }, [forceMode])

    const toggle = useCallback(() => {
      if (forceMode !== undefined) return // Locked: no-op.

      setInternalMode((prev) => {
        const next: CameraMode = prev === 'free' ? 'chase' : 'free'

        if (next === 'chase') {
          // Save free-camera parameters for restore on switch-back.
          const s = savedFreeCameraRef.current
          s.cameraPos.copy(camera.position)
          if (controlsRef.current) {
            s.target.copy(controlsRef.current.target)
          }
          s.saved = true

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

          // Animate smoothly from current chase camera to saved free-camera view.
          const s = savedFreeCameraRef.current
          if (s.saved) {
            const t = freeRestoreRef.current
            t.fromPos.copy(camera.position)
            if (controlsRef.current) {
              t.fromTarget.copy(controlsRef.current.target)
            } else {
              t.fromTarget.set(0, 0, 0)
            }
            t.toPos.copy(s.cameraPos)
            t.toTarget.copy(s.target)
            t.currentPos.copy(t.fromPos)
            t.currentTarget.copy(t.fromTarget)
            t.active = true
          } else if (controlsRef.current && carPoseRef.current) {
            const carPos = enuPositionToThree(carPoseRef.current.position)
            controlsRef.current.target.copy(carPos)
            controlsRef.current.update()
          }
        }

        return next
      })
    }, [camera, carPoseRef, forceMode])

    // Set to true when OrbitControls starts a drag. Reset by clearDrag().
    const wasDraggingRef = useRef(false)

    useLayoutEffect(() => {
      const ctrl = controlsRef.current
      if (!ctrl) return
      const onStart = () => {
        wasDraggingRef.current = true
      }
      ctrl.addEventListener('start', onStart)
      return () => {
        ctrl.removeEventListener('start', onStart)
      }
    }, [])

    const fitTrackInView = useCallback(
      (centerline: Vec3[], halfWidth: number): boolean => {
        if (centerline.length < 2) return false
        const ctrl = controlsRef.current
        if (!ctrl) return false
        const perspCam = camera as THREE.PerspectiveCamera

        // Frame the track outline plus buffer: centerline points and left/right
        // points offset by FIT_OUTLINE_BUFFER_FACTOR · halfWidth.
        const centerThree = centerline.map((p) => enuPositionToThree(p))
        const pts =
          halfWidth > 0
            ? (() => {
                const { leftBorder, rightBorder } = computeTrackBordersInThree(
                  centerThree,
                  halfWidth * FIT_OUTLINE_BUFFER_FACTOR,
                )
                return [...centerThree, ...leftBorder, ...rightBorder]
              })()
            : centerThree
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
        const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length
        let maxR2 = 0
        for (const p of pts) {
          const dx = p.x - cx
          const dz = p.z - cz
          const r2 = dx * dx + dz * dz
          if (r2 > maxR2) maxR2 = r2
        }
        const radius = Math.sqrt(maxR2)
        if (radius < FIT_MIN_TRACK_RADIUS) return false

        const elevRad = (DEFAULT_ELEVATION_DEG * Math.PI) / 180
        const fovV = perspCam.fov * (Math.PI / 180)
        const marginMin = VIEW_MARGIN_FRACTION

        // Project all points through the view-projection matrix and return
        // NDC min/max extents.
        const _camPos = new THREE.Vector3()
        const _target = new THREE.Vector3()
        const _up = new THREE.Vector3(0, 1, 0)
        const _camWorld = new THREE.Matrix4()
        const _viewProjMatrix = new THREE.Matrix4()
        const _projMatrix = perspCam.projectionMatrix.clone()
        // Vector4 (not Vector3) so the perspective w is preserved for the
        // behind-camera test and the manual perspective divide.
        const _clip = new THREE.Vector4()

        // Projects all points at the given distance/target (elevation and fov
        // fixed) and returns the NDC bounding box. `valid` is false when no
        // point lies in front of the camera; the box is then meaningless.
        const projectExtents = (
          dist3D: number,
          tx: number,
          tz: number,
        ): { minX: number; maxX: number; minY: number; maxY: number; valid: boolean } => {
          const hDist = dist3D * Math.cos(elevRad)
          const vDist = dist3D * Math.sin(elevRad)
          _camPos.set(tx, vDist, tz + hDist)
          _target.set(tx, 0, tz)

          // View = inverse of the camera world matrix. Matrix4.lookAt only sets
          // the orientation, so the eye translation must be added before
          // inverting; then compose with the (fixed-fov) projection.
          _camWorld.lookAt(_camPos, _target, _up).setPosition(_camPos)
          _viewProjMatrix.copy(_projMatrix).multiply(_camWorld.invert())

          let minX = Infinity,
            maxX = -Infinity
          let minY = Infinity,
            maxY = -Infinity
          let valid = false
          for (const p of pts) {
            _clip.set(p.x, p.y, p.z, 1).applyMatrix4(_viewProjMatrix)
            if (_clip.w <= 0) continue
            valid = true
            const x = _clip.x / _clip.w
            const y = _clip.y / _clip.w
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
          return { minX, maxX, minY, maxY, valid }
        }

        // Target half-extent (NDC) the tighter axis should reach: full viewport
        // minus the per-side margin.
        const fillTarget = 1 - marginMin

        // Residual vector for the 3 framing constraints, as a function of the
        // unknowns u = [targetX, targetZ, dist3D]:
        //   r0 → horizontal centering   (NDC centre x → 0)
        //   r1 → vertical centering     (NDC centre y → 0)
        //   r2 → tighter axis fills to the margin (larger half-extent → fillTarget)
        // Returns null when the projection is invalid for these unknowns.
        const residual = (u: [number, number, number]): [number, number, number] | null => {
          const { minX, maxX, minY, maxY, valid } = projectExtents(u[2], u[0], u[1])
          if (!valid) return null
          const halfX = (maxX - minX) / 2
          const halfY = (maxY - minY) / 2
          return [(minX + maxX) / 2, (minY + maxY) / 2, Math.max(halfX, halfY) - fillTarget]
        }

        // Seeds: centroid for the look-at target, elevation-aware near-edge
        // estimate for the distance.
        const tanElev = Math.tan(elevRad)
        const bottomTan = Math.tan(elevRad + fovV / 2)
        const seedDist =
          bottomTan > tanElev
            ? radius / ((1 - tanElev / bottomTan) * Math.cos(elevRad))
            : radius / Math.tan(fovV / 2)

        let u: [number, number, number] = [cx, cz, seedDist]

        // Finite-difference Newton iteration: build the 3×3 Jacobian by central
        // differences, solve J·Δu = −r, apply the step via line search.
        const _jac = new THREE.Matrix3()
        const _delta = new THREE.Vector3()
        for (let iter = 0; iter < FIT_MAX_ITERATIONS; iter++) {
          const r = residual(u)
          if (!r) break
          if (Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2])) < FIT_CONVERGENCE_TOL) break

          // Per-unknown finite-difference step (distance scaled by its seed).
          const steps: [number, number, number] = [
            radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
            radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
            seedDist * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
          ]

          // Jacobian columns: ∂r/∂u_j via central differences.
          const cols: Array<[number, number, number]> = []
          let singular = false
          for (let j = 0; j < 3; j++) {
            const up: [number, number, number] = [...u]
            const um: [number, number, number] = [...u]
            up[j] += steps[j]
            um[j] -= steps[j]
            const rp = residual(up)
            const rm = residual(um)
            if (!rp || !rm) {
              singular = true
              break
            }
            cols.push([
              (rp[0] - rm[0]) / (2 * steps[j]),
              (rp[1] - rm[1]) / (2 * steps[j]),
              (rp[2] - rm[2]) / (2 * steps[j]),
            ])
          }
          if (singular) break

          // THREE.Matrix3.set is row-major; columns map to (m[row][col]).
          _jac.set(
            cols[0][0],
            cols[1][0],
            cols[2][0],
            cols[0][1],
            cols[1][1],
            cols[2][1],
            cols[0][2],
            cols[1][2],
            cols[2][2],
          )
          const det = _jac.determinant()
          if (!Number.isFinite(det) || Math.abs(det) < FIT_JACOBIAN_MIN_DET) break

          // Δu = −J⁻¹·r
          _delta.set(r[0], r[1], r[2]).applyMatrix3(_jac.clone().invert()).multiplyScalar(-1)
          if (
            !Number.isFinite(_delta.x) ||
            !Number.isFinite(_delta.y) ||
            !Number.isFinite(_delta.z)
          )
            break

          // Damped line search: halve the step until the trial is valid and
          // reduces the residual ∞-norm. Required because the non-smooth max()
          // fill term makes the undamped Newton step prone to divergence. `u`
          // holds the best pose, so a failed search terminates the iteration.
          const norm0 = Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2]))
          let alpha = 1
          let stepped = false
          for (let bt = 0; bt < FIT_MAX_LINE_SEARCH_STEPS; bt++) {
            const trial: [number, number, number] = [
              u[0] + _delta.x * alpha,
              u[1] + _delta.y * alpha,
              Math.max(ORBIT_MIN_DISTANCE, Math.min(ORBIT_MAX_DISTANCE, u[2] + _delta.z * alpha)),
            ]
            const rt = residual(trial)
            if (rt && Math.max(Math.abs(rt[0]), Math.abs(rt[1]), Math.abs(rt[2])) < norm0) {
              u = trial
              stepped = true
              break
            }
            alpha *= 0.5
          }
          if (!stepped) break
        }

        const [targetX, targetZ, dist3D] = u
        const horizDist = dist3D * Math.cos(elevRad)
        const vertDist = dist3D * Math.sin(elevRad)
        const camPos = new THREE.Vector3(targetX, vertDist, targetZ + horizDist)
        const target = new THREE.Vector3(targetX, 0, targetZ)

        ctrl.target.copy(target)
        camera.position.copy(camPos)
        ctrl.update()
        return true
      },
      [camera],
    )

    useImperativeHandle(
      ref,
      () => ({
        mode,
        toggle,
        fitTrackInView,
        get wasDragging() {
          return wasDraggingRef.current
        },
        clearDrag: () => {
          wasDraggingRef.current = false
        },
      }),
      [mode, toggle, fitTrackInView],
    )

    // Auto-fit on first centerline data; retry until OrbitControls is ready.
    const didInitialFitRef = useRef(false)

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

    useFrame((_state, dt) => {
      const ctrl = controlsRef.current
      if (!ctrl) return

      if (
        !didInitialFitRef.current &&
        centerline &&
        centerline.length >= 2 &&
        (halfWidth ?? 0) >= 0 &&
        fitTrackInView(centerline, halfWidth ?? 0)
      ) {
        didInitialFitRef.current = true
      }

      // Animated transition from chase back to the saved free-camera view.
      const t = freeRestoreRef.current
      if (t.active) {
        t.currentPos.lerpVectors(t.currentPos, t.toPos, FREE_RESTORE_LERP)
        t.currentTarget.lerpVectors(t.currentTarget, t.toTarget, FREE_RESTORE_LERP)
        camera.position.copy(t.currentPos)
        ctrl.target.copy(t.currentTarget)

        if (
          t.currentPos.distanceToSquared(t.toPos) < 0.0001 &&
          t.currentTarget.distanceToSquared(t.toTarget) < 0.0001
        ) {
          camera.position.copy(t.toPos)
          ctrl.target.copy(t.toTarget)
          t.active = false
        }
        ctrl.enabled = false
        ctrl.update()
        return
      }

      ctrl.enabled = !isChase && !orbitDisabled

      const carPose = active ? carPoseRef.current : null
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
              CHASE_OFFSET_BEHIND * CHASE_OFFSET_BEHIND + CHASE_OFFSET_UP * CHASE_OFFSET_UP,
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

        // Lerp toward the target for smooth following. Frame-rate independent:
        // the blend factor is derived from dt so the settle time is constant
        // regardless of refresh rate.
        if (cs.initialized) {
          const a = 1 - Math.exp(-CHASE_RESPONSIVENESS * dt)
          _lerpCameraPos.lerpVectors(cs.cameraPos, _cameraPos, a)
          _lerpTargetPos.lerpVectors(cs.target, _targetPos, a)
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
        minDistance={ORBIT_MIN_DISTANCE}
        maxDistance={ORBIT_MAX_DISTANCE}
        maxPolarAngle={Math.PI / 2 + 0.3} // allow slight below-horizon
      />
    )
  },
)
