import { useEffect, useMemo, useRef, memo } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { Pose3D } from '../../zenoh/types'

const MAX_STEER_RAD = 0.698 // max steering angle [rad] from vehicle_info.param.yaml

interface ControlCmd {
  steering: number
  throttle: number
  brake: number
}

interface CarModelProps {
  carPoseRef: MutableRefObject<Pose3D | null>
  controlCmdRef: MutableRefObject<ControlCmd | null>
}

const MODEL_PATH = '/models/tuwr_edge.min.glb'

/**
 * Renders the TUW Racing Edge GLB at the car's live ENU odometry pose.
 * The ENU→three conversion (coords.ts) aligns the Blender Z-up model.
 * Hidden until the first odometry message.
 *
 * Pose is read from a ref and applied imperatively in useFrame so
 * odometry (~250 Hz) never triggers React re-renders.
 *
 * Front wheels (WHEEL_LF/SUSP_LF and WHEEL_RF/SUSP_RF) are re-parented
 * under steering pivot groups so they can be rotated around the car-local
 * up axis (+Z, Blender model) based on the live control command steering.
 */
export const CarModel = memo(function CarModel({ carPoseRef, controlCmdRef }: CarModelProps) {
  const { scene } = useGLTF(MODEL_PATH)

  // Clone to avoid mutating the cached original. Hidden until the first
  // odometry message sets a valid pose.
  const clonedScene = useMemo(() => {
    const cloned = scene.clone()
    cloned.visible = false
    return cloned
  }, [scene])

  // Front wheel steering pivots. Wheels are re-parented under pivot groups
  // whose Z rotation (car-local up, Blender Z-up) follows the steering command.
  const steerPivotLFRef = useRef<THREE.Group | null>(null)
  const steerPivotRFRef = useRef<THREE.Group | null>(null)

  const pivotSetupRanRef = useRef(false)

  useEffect(() => {
    if (pivotSetupRanRef.current) return
    pivotSetupRanRef.current = true

    let wheelLF: THREE.Object3D | null = null
    let suspLF: THREE.Object3D | null = null
    let wheelRF: THREE.Object3D | null = null
    let suspRF: THREE.Object3D | null = null

    clonedScene.traverse((obj) => {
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

    // Update matrices so we can map descendant positions into the car frame.
    clonedScene.updateWorldMatrix(false, true)

    const buildPivot = (nodes: Array<THREE.Object3D | null>): THREE.Group | null => {
      const first = nodes.find((n) => n !== null)
      if (!first) return null

      // Wheel centre from the bounding box of the entire subtree, not the
      // node origin — GLTF stores the geometry offset in vertex data.
      const box = new THREE.Box3()
      for (const node of nodes) {
        if (!node) continue
        box.expandByObject(node)
      }
      const centreCar = new THREE.Vector3()
      box.getCenter(centreCar)
      clonedScene.worldToLocal(centreCar)

      const pivot = new THREE.Group()
      pivot.position.copy(centreCar)
      clonedScene.add(pivot)

      // Re-parent each node under the pivot, keeping its car-frame position.
      const nodeCar = new THREE.Vector3()
      for (const node of nodes) {
        if (!node) continue
        node.getWorldPosition(nodeCar)
        clonedScene.worldToLocal(nodeCar)
        node.removeFromParent()
        pivot.add(node)
        node.position.copy(nodeCar).sub(centreCar)
      }

      return pivot
    }

    steerPivotLFRef.current = buildPivot([wheelLF, suspLF])
    steerPivotRFRef.current = buildPivot([wheelRF, suspRF])
  }, [clonedScene])

  // Mutate the live object through a ref each frame (not the memoized value).
  const objectRef = useRef<THREE.Object3D | null>(null)

  // Remember the last valid pose so the car stays at its previous location
  // during brief gaps in the odometry stream (e.g. sim reset).  The bridge
  // may emit a zero-position odometry message during the AirSim reset
  // sequence — the non-null payload bypasses the null check above, so we
  // also reject precise-origin poses when a credible last location exists.
  const lastPoseRef = useRef<Pose3D | null>(null)

  // Requires Canvas frameloop="always".
  useFrame(() => {
    const obj = objectRef.current
    if (!obj) return

    let pose: Pose3D | null = carPoseRef.current

    // If the live ref is null (subscription tearing down), keep the last
    // position so the car stays put instead of hiding.
    if (!pose) {
      pose = lastPoseRef.current
    } else if (
      lastPoseRef.current !== null &&
      pose.position.x === 0 &&
      pose.position.y === 0 &&
      pose.position.z === 0
    ) {
      // Transient zero-odom artefact during sim reset — ignore and hold the
      // previous pose for one tick.  The next frame (or the one after) will
      // carry the true reset position and the car snaps there seamlessly.
      pose = lastPoseRef.current
    }

    if (!pose) {
      obj.visible = false
      return
    }
    lastPoseRef.current = pose
    enuPositionToThreeInto(pose.position, obj.position)
    enuQuatToThreeInto(pose.orientation, obj.quaternion)
    obj.visible = true

    const steeringAngle = (controlCmdRef.current?.steering ?? 0) * MAX_STEER_RAD
    // Car-local up is +Z (Blender Z-up model).  Positive steering command
    // means turn left, which requires negative Z rotation (right-hand rule).
    if (steerPivotLFRef.current) steerPivotLFRef.current.rotation.z = -steeringAngle
    if (steerPivotRFRef.current) steerPivotRFRef.current.rotation.z = -steeringAngle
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
