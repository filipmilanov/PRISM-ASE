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
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { enuPositionToThree } from './coords'
import { computeTrackBordersInThree } from './trackBorders'
import type { CarRenderPose } from './carRenderPose'
import type { Vec3 } from '../../zenoh/types'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type CameraMode = 'free' | 'chase' | 'overview'

const DEFAULT_ELEVATION_DEG = 45
/** Fraction of the viewport reserved as margin (per side). */
const VIEW_MARGIN_FRACTION = 0.025

export interface CameraControllerHandle {
  mode: CameraMode
  setMode: (mode: CameraMode) => void
  toggle: () => void
  readonly wasDragging: boolean
  clearDrag: () => void
  fitTrackInView: (centerline: Vec3[], halfWidth: number) => void
}

interface CameraControllerProps {
  /** Shared smoothed render pose (three.js space) driven by CarPoseDriver. */
  carRenderPoseRef: MutableRefObject<CarRenderPose>
  active?: boolean
  forceMode?: CameraMode
  orbitDisabled?: boolean
  onModeChange?: (mode: CameraMode) => void
  centerline?: Vec3[]
  halfWidth?: number
}

const FREE_RESTORE_RATE = 8

// Chase camera
const CHASE_RADIUS_DEFAULT = 30
const CHASE_THETA_DEFAULT = Math.PI / 4 // 45° from vertical — angled from behind the car
const CHASE_RADIUS_MIN = 3
const CHASE_RADIUS_MAX = 150

// Overview camera
const OVERVIEW_HEIGHT_DEFAULT = 80 // metres above ground
const OVERVIEW_HEIGHT_MIN = 10
const OVERVIEW_HEIGHT_MAX = 500

const ORBIT_MIN_DISTANCE = 2
const ORBIT_MAX_DISTANCE = 300

const FIT_MIN_TRACK_RADIUS = 1e-6
const FIT_CONVERGENCE_TOL = 5e-4
const FIT_MAX_ITERATIONS = 10
const FIT_MAX_LINE_SEARCH_STEPS = 20
const FIT_FD_REL_STEP = 1e-3
const FIT_FD_ABS_STEP = 1e-4
const FIT_JACOBIAN_MIN_DET = 1e-12
const FIT_OUTLINE_BUFFER_FACTOR = 2

// Reusable temp for the per-frame chase forward direction (one camera instance).
const _camFwd = new THREE.Vector3()

export const CameraController = forwardRef<CameraControllerHandle, CameraControllerProps>(
  function CameraController(
    {
      carRenderPoseRef,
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

    // Always-current ref — safe to read in event handlers and RAF without stale closures.
    const modeRef = useRef<CameraMode>(mode)
    modeRef.current = mode

    const centerlineRef = useRef(centerline)
    centerlineRef.current = centerline

    const onModeChangeRef = useRef(onModeChange)
    useEffect(() => {
      onModeChangeRef.current = onModeChange
    })
    useEffect(() => {
      onModeChangeRef.current?.(mode)
    }, [mode])

    const savedFreeCameraRef = useRef<{
      cameraPos: THREE.Vector3
      target: THREE.Vector3
      saved: boolean
    }>({
      cameraPos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      saved: false,
    })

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

    const mouseStateRef = useRef({
      isDragging: false,
      lastX: 0,
      lastY: 0,
      radius: CHASE_RADIUS_DEFAULT,
      theta: CHASE_THETA_DEFAULT,
      phi: 0,
    })

    const overviewStateRef = useRef({
      height: OVERVIEW_HEIGHT_DEFAULT,
      panX: 0,
      panZ: 0,
      isDragging: false,
      lastX: 0,
      lastY: 0,
    })

    // Handle forced mode transitions (viewer ↔ editor).
    const prevForceRef = useRef(forceMode)
    useEffect(() => {
      const prev = prevForceRef.current
      prevForceRef.current = forceMode

      if (prev !== 'free' && forceMode === 'free') {
        mouseStateRef.current.isDragging = false
        overviewStateRef.current.isDragging = false
        camera.up.set(0, 1, 0)
        controlsRef.current?.update()
        setInternalMode('free')
      }
    }, [forceMode, camera])

    const setMode = useCallback(
      (next: CameraMode) => {
        if (forceMode !== undefined) return

        setInternalMode((prev) => {
          if (prev === next) return prev

          // Save free-camera position for restore on switch-back.
          if (prev === 'free') {
            const s = savedFreeCameraRef.current
            s.cameraPos.copy(camera.position)
            if (controlsRef.current) s.target.copy(controlsRef.current.target)
            s.saved = true
          }

          mouseStateRef.current.isDragging = false
          overviewStateRef.current.isDragging = false

          if (next === 'chase') {
            mouseStateRef.current.radius = CHASE_RADIUS_DEFAULT
            mouseStateRef.current.theta = CHASE_THETA_DEFAULT
            mouseStateRef.current.phi = 0
            camera.up.set(0, 1, 0)
          } else if (next === 'overview') {
            const cl = centerlineRef.current
            if (cl && cl.length >= 2) {
              const pts = cl.map((p) => enuPositionToThree(p))
              const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
              const cz = pts.reduce((s, p) => s + p.z, 0) / pts.length
              let maxR = 0
              for (const p of pts) {
                const ddx = p.x - cx
                const ddz = p.z - cz
                const r = Math.sqrt(ddx * ddx + ddz * ddz)
                if (r > maxR) maxR = r
              }
              overviewStateRef.current.panX = cx
              overviewStateRef.current.panZ = cz
              if (maxR > 0) {
                const perspCam = camera as THREE.PerspectiveCamera
                const fovRad = (perspCam.fov * Math.PI) / 180
                const aspect = gl.domElement.clientWidth / gl.domElement.clientHeight
                const h = (maxR * 1.4) / (Math.tan(fovRad / 2) * Math.min(1, aspect))
                overviewStateRef.current.height = Math.max(
                  OVERVIEW_HEIGHT_MIN,
                  Math.min(OVERVIEW_HEIGHT_MAX, h),
                )
              } else {
                overviewStateRef.current.height = OVERVIEW_HEIGHT_DEFAULT
              }
            } else {
              overviewStateRef.current.panX = controlsRef.current?.target.x ?? 0
              overviewStateRef.current.panZ = controlsRef.current?.target.z ?? 0
              overviewStateRef.current.height = Math.max(OVERVIEW_HEIGHT_MIN, camera.position.y)
            }
          } else {
            // next === 'free'
            camera.up.set(0, 1, 0)
            const s = savedFreeCameraRef.current
            if (s.saved) {
              const t = freeRestoreRef.current
              t.fromPos.copy(camera.position)
              t.fromTarget.copy(controlsRef.current?.target ?? new THREE.Vector3())
              t.toPos.copy(s.cameraPos)
              t.toTarget.copy(s.target)
              t.currentPos.copy(t.fromPos)
              t.currentTarget.copy(t.fromTarget)
              t.active = true
            } else if (controlsRef.current && carRenderPoseRef.current.valid) {
              controlsRef.current.target.copy(carRenderPoseRef.current.position)
              controlsRef.current.update()
            }
          }

          return next
        })
      },
      [camera, carRenderPoseRef, forceMode, gl],
    )

    const toggle = useCallback(() => {
      setMode(modeRef.current === 'free' ? 'chase' : 'free')
    }, [setMode])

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
      (centerline: Vec3[], halfWidth: number) => {
        if (centerline.length < 2) return
        const ctrl = controlsRef.current
        if (!ctrl) return
        const perspCam = camera as THREE.PerspectiveCamera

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
        if (radius < FIT_MIN_TRACK_RADIUS) return

        const elevRad = (DEFAULT_ELEVATION_DEG * Math.PI) / 180
        const fovV = perspCam.fov * (Math.PI / 180)
        const marginMin = VIEW_MARGIN_FRACTION

        const _camPos = new THREE.Vector3()
        const _target = new THREE.Vector3()
        const _up = new THREE.Vector3(0, 1, 0)
        const _camWorld = new THREE.Matrix4()
        const _viewProjMatrix = new THREE.Matrix4()
        const _projMatrix = perspCam.projectionMatrix.clone()
        const _clip = new THREE.Vector4()

        const projectExtents = (
          dist3D: number,
          tx: number,
          tz: number,
        ): { minX: number; maxX: number; minY: number; maxY: number; valid: boolean } => {
          const hDist = dist3D * Math.cos(elevRad)
          const vDist = dist3D * Math.sin(elevRad)
          _camPos.set(tx, vDist, tz + hDist)
          _target.set(tx, 0, tz)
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

        const fillTarget = 1 - marginMin

        const residual = (u: [number, number, number]): [number, number, number] | null => {
          const { minX, maxX, minY, maxY, valid } = projectExtents(u[2], u[0], u[1])
          if (!valid) return null
          const halfX = (maxX - minX) / 2
          const halfY = (maxY - minY) / 2
          return [(minX + maxX) / 2, (minY + maxY) / 2, Math.max(halfX, halfY) - fillTarget]
        }

        const tanElev = Math.tan(elevRad)
        const bottomTan = Math.tan(elevRad + fovV / 2)
        const seedDist =
          bottomTan > tanElev
            ? radius / ((1 - tanElev / bottomTan) * Math.cos(elevRad))
            : radius / Math.tan(fovV / 2)

        let u: [number, number, number] = [cx, cz, seedDist]

        const _jac = new THREE.Matrix3()
        const _delta = new THREE.Vector3()
        for (let iter = 0; iter < FIT_MAX_ITERATIONS; iter++) {
          const r = residual(u)
          if (!r) break
          if (Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2])) < FIT_CONVERGENCE_TOL) break

          const steps: [number, number, number] = [
            radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
            radius * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
            seedDist * FIT_FD_REL_STEP + FIT_FD_ABS_STEP,
          ]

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

          _delta.set(r[0], r[1], r[2]).applyMatrix3(_jac.clone().invert()).multiplyScalar(-1)
          if (
            !Number.isFinite(_delta.x) ||
            !Number.isFinite(_delta.y) ||
            !Number.isFinite(_delta.z)
          )
            break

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
      },
      [camera],
    )

    useImperativeHandle(
      ref,
      () => ({
        mode,
        setMode,
        toggle,
        fitTrackInView,
        get wasDragging() {
          return wasDraggingRef.current
        },
        clearDrag: () => {
          wasDraggingRef.current = false
        },
      }),
      [mode, setMode, toggle, fitTrackInView],
    )

    const didInitialFitRef = useRef(false)
    useEffect(() => {
      if (
        !didInitialFitRef.current &&
        centerline &&
        centerline.length >= 2 &&
        (halfWidth ?? 0) >= 0
      ) {
        didInitialFitRef.current = true
        fitTrackInView(centerline, halfWidth ?? 0)
      }
    }, [centerline, halfWidth, fitTrackInView])

    // Pointer and wheel events — active in chase and overview modes.
    useEffect(() => {
      const canvas = gl.domElement
      if (mode === 'free') return

      const onPointerDown = (e: PointerEvent) => {
        const m = modeRef.current
        if (m === 'chase') {
          mouseStateRef.current.isDragging = true
          mouseStateRef.current.lastX = e.clientX
          mouseStateRef.current.lastY = e.clientY
        } else if (m === 'overview') {
          overviewStateRef.current.isDragging = true
          overviewStateRef.current.lastX = e.clientX
          overviewStateRef.current.lastY = e.clientY
        }
        canvas.setPointerCapture(e.pointerId)
      }

      const onPointerMove = (e: PointerEvent) => {
        const m = modeRef.current
        if (m === 'chase') {
          const ms = mouseStateRef.current
          if (!ms.isDragging) return
          const dx = e.clientX - ms.lastX
          const dy = e.clientY - ms.lastY
          ms.lastX = e.clientX
          ms.lastY = e.clientY
          ms.phi -= dx * 0.005
          ms.theta = Math.max(0.01, Math.min(Math.PI / 2, ms.theta - dy * 0.005))
        } else if (m === 'overview') {
          const ov = overviewStateRef.current
          if (!ov.isDragging) return
          const dx = e.clientX - ov.lastX
          const dy = e.clientY - ov.lastY
          ov.lastX = e.clientX
          ov.lastY = e.clientY
          // Pan speed scales with height so dragging feels consistent at any zoom.
          const speed = ov.height * 0.002
          ov.panX -= dx * speed
          ov.panZ -= dy * speed
        }
      }

      const releasePointer = (e: PointerEvent) => {
        mouseStateRef.current.isDragging = false
        overviewStateRef.current.isDragging = false
        canvas.releasePointerCapture(e.pointerId)
      }

      const onWheel = (e: WheelEvent) => {
        e.preventDefault()
        const m = modeRef.current
        if (m === 'chase') {
          const ms = mouseStateRef.current
          ms.radius = Math.max(
            CHASE_RADIUS_MIN,
            Math.min(CHASE_RADIUS_MAX, ms.radius + e.deltaY * 0.1),
          )
        } else if (m === 'overview') {
          const ov = overviewStateRef.current
          ov.height = Math.max(
            OVERVIEW_HEIGHT_MIN,
            Math.min(OVERVIEW_HEIGHT_MAX, ov.height * (1 + e.deltaY * 0.001)),
          )
        }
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
    }, [mode, gl])

    useFrame((_state, dt) => {
      const ctrl = controlsRef.current
      if (!ctrl) return

      // Animated transition from chase/overview back to saved free-camera view.
      const t = freeRestoreRef.current
      if (t.active) {
        const ra = 1 - Math.exp(-FREE_RESTORE_RATE * dt)
        t.currentPos.lerpVectors(t.currentPos, t.toPos, ra)
        t.currentTarget.lerpVectors(t.currentTarget, t.toTarget, ra)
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

      const currentMode = modeRef.current

      // Overview: fixed top-down, north (ENU Y+) at the top of the screen.
      // up = (0,0,−1) so that Three.js −Z (= ENU north) points upward on screen.
      if (currentMode === 'overview') {
        const { height, panX, panZ } = overviewStateRef.current
        camera.position.set(panX, height, panZ)
        camera.up.set(0, 0, -1)
        camera.lookAt(panX, 0, panZ)
        ctrl.target.set(panX, 0, panZ)
        ctrl.enabled = false
        return
      }

      ctrl.enabled = currentMode === 'free' && !orbitDisabled

      const carRender = carRenderPoseRef.current
      if (currentMode === 'chase' && active && carRender.valid) {
        const carPos = carRender.position
        const { radius, theta, phi: userPhi } = mouseStateRef.current

        // Forward = three.js +X rotated by the smoothed orientation (ROS body X
        // maps to three +X — see coords.ts).
        const fwd = _camFwd.set(1, 0, 0).applyQuaternion(carRender.quaternion)
        const effectivePhi = Math.atan2(-fwd.x, -fwd.z) + userPhi

        camera.position.set(
          carPos.x + radius * Math.sin(theta) * Math.sin(effectivePhi),
          carPos.y + radius * Math.cos(theta),
          carPos.z + radius * Math.sin(theta) * Math.cos(effectivePhi),
        )
        camera.up.set(0, 1, 0)
        camera.lookAt(carPos.x, carPos.y, carPos.z)
        ctrl.target.copy(carPos)
        return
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
        maxPolarAngle={Math.PI / 2 + 0.3}
      />
    )
  },
)
