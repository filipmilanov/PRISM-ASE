import { useEffect, useMemo, useRef, memo } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { CarRenderPose } from './carRenderPose'

const MAX_STEER_RAD = Math.PI / 6 // 30° — typical formula student max steering angle

interface ControlCmd {
  steering: number
  throttle: number
  brake: number
}

interface CarModelProps {
  /** Shared smoothed render pose (three.js space) driven by CarPoseDriver. */
  renderPoseRef: MutableRefObject<CarRenderPose>
  controlCmdRef: MutableRefObject<ControlCmd | null>
}

const MODEL_PATH = '/models/tuwr_edge.min.glb'

/**
 * Renders the TUW Racing Edge GLB at the car's live ENU odometry pose.
 * The ENU→three conversion (coords.ts) aligns the Blender Z-up model.
 * Hidden until the first odometry message.
 *
 * The smoothed pose is read from a ref and applied imperatively in useFrame so
 * odometry (~250 Hz) never triggers React re-renders.
 *
 * Front wheels (WHEEL_LF/SUSP_LF and WHEEL_RF/SUSP_RF) are re-parented
 * under steering pivot groups so they can be rotated around the kingpin
 * (Z in the Blender Z-up model space) axis based on the live control
 * command steering value.
 */
export const CarModel = memo(function CarModel({ renderPoseRef, controlCmdRef }: CarModelProps) {
  const { scene } = useGLTF(MODEL_PATH)

  // Refs to the steering pivot groups — written after render via useEffect so
  // useFrame can mutate them without violating react-hooks/immutability.
  const steerPivotLFRef = useRef<THREE.Group | null>(null)
  const steerPivotRFRef = useRef<THREE.Group | null>(null)

  // Clone to avoid mutating the cached original. Hidden until the first
  // odometry message sets a valid pose.
  //
  // Front wheel nodes (WHEEL_LF/SUSP_LF, WHEEL_RF/SUSP_RF) are re-parented
  // under steering pivot Groups. The pivot origin is placed at the wheel's
  // bounding-box center in the scene root's local space — that's the kingpin
  // axis. attach() is used instead of add() so the world transform is
  // preserved regardless of where the node sits in the GLB hierarchy.
  const { clonedScene, steerPivotLF, steerPivotRF } = useMemo(() => {
    const cloned = scene.clone()
    cloned.visible = false
    cloned.updateWorldMatrix(true, true)

    let wheelLF: THREE.Object3D | null = null
    let suspLF: THREE.Object3D | null = null
    let wheelRF: THREE.Object3D | null = null
    let suspRF: THREE.Object3D | null = null

    cloned.traverse((obj) => {
      switch (obj.name) {
        case 'WHEEL_LF':
          wheelLF = obj
          break
        case 'SUSP_LF':
          suspLF = obj
          break
        case 'WHEEL_RF':
          wheelRF = obj
          break
        case 'SUSP_RF':
          suspRF = obj
          break
      }
    })

    function buildSteerPivot(nodes: Array<THREE.Object3D | null>): THREE.Group {
      const anchor = nodes.find((n): n is THREE.Object3D => n !== null)
      const pivotPos = new THREE.Vector3()
      if (anchor) {
        new THREE.Box3().setFromObject(anchor).getCenter(pivotPos)
        cloned.worldToLocal(pivotPos)
      }
      const pivot = new THREE.Group()
      pivot.position.copy(pivotPos)
      for (const node of nodes) {
        if (!node) continue
        pivot.attach(node)
      }
      cloned.add(pivot)
      return pivot
    }

    return {
      clonedScene: cloned,
      steerPivotLF: buildSteerPivot([wheelLF, suspLF]),
      steerPivotRF: buildSteerPivot([wheelRF, suspRF]),
    }
  }, [scene])

  useEffect(() => {
    steerPivotLFRef.current = steerPivotLF
    steerPivotRFRef.current = steerPivotRF
  }, [steerPivotLF, steerPivotRF])

  // Mutate the live object through a ref each frame (not the memoized value).
  const objectRef = useRef<THREE.Object3D | null>(null)

  // Requires Canvas frameloop="always".
  useFrame(() => {
    const obj = objectRef.current
    if (!obj) return
    const pose = renderPoseRef.current
    if (!pose.valid) {
      obj.visible = false
      return
    }
    obj.position.copy(pose.position)
    obj.quaternion.copy(pose.quaternion)
    obj.visible = true

    const steeringAngle = -(controlCmdRef.current?.steering ?? 0) * MAX_STEER_RAD
    if (steerPivotLFRef.current) steerPivotLFRef.current.rotation.z = steeringAngle
    if (steerPivotRFRef.current) steerPivotRFRef.current.rotation.z = steeringAngle
  })

  // Dispose the cloned scene on unmount.
  useEffect(() => {
    return () => {
      clonedScene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry?.dispose()
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose())
          } else {
            child.material?.dispose()
          }
        }
      })
    }
  }, [clonedScene])

  return <primitive ref={objectRef} object={clonedScene} />
})
