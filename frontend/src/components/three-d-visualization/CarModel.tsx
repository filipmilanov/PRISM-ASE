import { useEffect, useMemo, useRef, memo } from 'react'
import type { MutableRefObject } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { Pose3D } from '../../zenoh/types'

interface CarModelProps {
  carPoseRef: MutableRefObject<Pose3D | null>
}

const MODEL_PATH = '/models/tuwr_edge.min.glb'

/**
 * Renders the TUW Racing Edge GLB at the car's live ENU odometry pose.
 * The ENU→three conversion (coords.ts) aligns the Blender Z-up model.
 * Hidden until the first odometry message.
 *
 * Pose is read from a ref and applied imperatively in useFrame so
 * odometry (~250 Hz) never triggers React re-renders.
 */
export const CarModel = memo(function CarModel({ carPoseRef }: CarModelProps) {
  const { scene } = useGLTF(MODEL_PATH)

  // Clone to avoid mutating the cached original. Hidden until the first
  // odometry message sets a valid pose.
  const clonedScene = useMemo(() => {
    const cloned = scene.clone()
    cloned.visible = false
    return cloned
  }, [scene])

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
