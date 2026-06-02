import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { enuPositionToThree, enuQuatToThree } from './coords'
import type { Pose3D } from '../../zenoh/types'

interface CarModelProps {
  carPose: Pose3D | null
}

/**
 * Loads the TUW Racing Edge GLB and places it at the car's live ENU odometry
 * pose. The ENU→three conversion (see coords.ts) already makes the Blender
 * Z-up model stand upright and face the right way, so no model correction is
 * needed. Hidden until pose data arrives.
 */
export function CarModel({ carPose }: CarModelProps) {
  const { scene } = useGLTF('/models/tuwr_edge.glb')

  // Clone the scene to avoid mutating the cached original.
  const clonedScene = useMemo(() => scene.clone(), [scene])

  const { position, quaternion, visible } = useMemo(() => {
    if (!carPose) {
      return { position: [0, 0, 0] as const, quaternion: [0, 0, 0, 1] as const, visible: false }
    }

    const pos = enuPositionToThree(carPose.position)
    const q = enuQuatToThree(carPose.orientation)

    return {
      position: [pos.x, pos.y, pos.z] as const,
      quaternion: [q.x, q.y, q.z, q.w] as const,
      visible: true,
    }
  }, [carPose])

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

  if (!visible) return null

  return <primitive object={clonedScene} position={position} quaternion={quaternion} />
}
