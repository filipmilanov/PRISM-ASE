import { useEffect, useMemo, useRef, memo } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { Pose3D } from '../../zenoh/types'

const MAX_STEER_RAD = Math.PI / 6 // 30° — typical formula student max steering angle

interface ControlCmd {
  steering: number
  throttle: number
  brake: number
}

interface CarModelProps {
  carPoseRef: MutableRefObject<Pose3D | null>
  controlCmdRef: MutableRefObject<ControlCmd | null>
}

/**
 * Renders the TUW Racing Edge GLB at the car's live ENU odometry pose.
 * The ENU→three conversion (coords.ts) aligns the Blender Z-up model.
 * Hidden until the first odometry message.
 *
 * Pose is read from a ref and applied imperatively in useFrame so
 * odometry (~250 Hz) never triggers React re-renders.
 *
 * Front wheels (WHEEL_LF/SUSP_LF and WHEEL_RF/SUSP_RF) are re-parented
 * under steering pivot groups so they can be rotated around the kingpin
 * (Y) axis based on the live control command steering value.
 */
export const CarModel = memo(function CarModel({ carPoseRef, controlCmdRef }: CarModelProps) {
  const { scene } = useGLTF('/models/tuwr_edge.glb')

  // Clone to avoid mutating the cached original. Hidden until the first
  // odometry message sets a valid pose.
  //
  // Front wheel nodes (WHEEL_LF, SUSP_LF, WHEEL_RF, SUSP_RF) are direct
  // children of the scene root in the GLB with their pivot at the scene
  // origin. To steer them, each pair is re-parented under a Group whose
  // origin sits on the wheel's steering (kingpin) axis. Pivot positions
  // were derived from the GLB bounding boxes:
  //   center_scaled = bbox_center * node_scale + node_translation
  //   LF: (0.629, 0, 0.320)   RF: (-0.628, 0, 0.315)   (Y=0, rotating about vertical)
  // Refs to the steering pivot groups — written after render via useEffect so
  // useFrame can mutate them without violating react-hooks/immutability.
  const steerPivotLFRef = useRef<THREE.Group | null>(null)
  const steerPivotRFRef = useRef<THREE.Group | null>(null)

  const { clonedScene, steerPivotLF, steerPivotRF } = useMemo(() => {
    const cloned = scene.clone()
    cloned.visible = false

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

    function buildSteerPivot(
      pivotPos: THREE.Vector3,
      nodes: Array<THREE.Object3D | null>,
    ): THREE.Group {
      const pivot = new THREE.Group()
      pivot.position.copy(pivotPos)
      for (const node of nodes) {
        if (!node) continue
        cloned.remove(node)
        // Shift the node's local origin so it stays in place relative to the new parent.
        node.position.sub(pivotPos)
        pivot.add(node)
      }
      cloned.add(pivot)
      return pivot
    }

    return {
      clonedScene: cloned,
      steerPivotLF: buildSteerPivot(new THREE.Vector3(0.629, 0, 0.32), [wheelLF, suspLF]),
      steerPivotRF: buildSteerPivot(new THREE.Vector3(-0.628, 0, 0.315), [wheelRF, suspRF]),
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
    const pose = carPoseRef.current
    if (!pose) {
      obj.visible = false
      return
    }
    enuPositionToThreeInto(pose.position, obj.position)
    enuQuatToThreeInto(pose.orientation, obj.quaternion)
    obj.visible = true

    const steeringAngle = (controlCmdRef.current?.steering ?? 0) * MAX_STEER_RAD
    if (steerPivotLFRef.current) steerPivotLFRef.current.rotation.y = steeringAngle
    if (steerPivotRFRef.current) steerPivotRFRef.current.rotation.y = steeringAngle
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
