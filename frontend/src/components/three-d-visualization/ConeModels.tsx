import { useMemo, useLayoutEffect, useRef, useEffect } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { Quat, Vec3 } from '../../zenoh/types'

// fs_msgs/Cone color enum: BLUE=0, YELLOW=1, ORANGE_BIG=2, ORANGE_SMALL=3, UNKNOWN=4
const BLUE = 0
const YELLOW = 1
const ORANGE_BIG = 2
const ORANGE_SMALL = 3

/** A single cone from the track message. */
export interface ConeDatum {
  position: Vec3
  /** Live FSDS physics orientation — cones can be tipped over. */
  orientation: Quat
  color: number
}

type ConePose = { position: Vec3; orientation: Quat }

interface ConeModelsProps {
  cones: ConeDatum[]
}

/** Model paths keyed by cone color enum value. */
const CONE_MODEL_PATHS: Record<number, string> = {
  [BLUE]: '/models/traffic-cone-mini-blue.glb',
  [YELLOW]: '/models/traffic-cone-mini-yellow.glb',
  [ORANGE_BIG]: '/models/traffic-cone-big-orange.glb',
  [ORANGE_SMALL]: '/models/traffic-cone-mini-orange.glb',
}

const SUPPORTED_COLORS = [BLUE, YELLOW, ORANGE_BIG, ORANGE_SMALL] as const

/** Renders all track cones, instanced and partitioned by color. */
export function ConeModels({ cones }: ConeModelsProps) {
  // Partition cones by color (stable array identity when data unchanged).
  const partitioned = useMemo(() => {
    const byColor: Record<number, ConePose[]> = {
      [BLUE]: [],
      [YELLOW]: [],
      [ORANGE_BIG]: [],
      [ORANGE_SMALL]: [],
    }
    for (const cone of cones) {
      if (cone.color in byColor) {
        byColor[cone.color].push({ position: cone.position, orientation: cone.orientation })
      }
      // UNKNOWN is skipped.
    }
    return byColor
  }, [cones])

  return (
    <>
      {SUPPORTED_COLORS.map((color) => (
        <ConeInstancedGroup
          key={color}
          modelPath={CONE_MODEL_PATHS[color]}
          poses={partitioned[color]}
        />
      ))}
    </>
  )
}

// A cone GLB has several primitives (a square base plus a multi-material
// body). We draw one InstancedMesh per primitive, and they all share the same
// per-cone matrices, so the whole cone shows at every pose — not just its
// first mesh.

const _tmpVec = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpMat = new THREE.Matrix4()
const _scale = new THREE.Vector3(1, 1, 1)

/** One cone primitive with the model transform baked into the geometry. */
interface ConePart {
  geometry: THREE.BufferGeometry
  material: THREE.Material | THREE.Material[]
}

function ConeInstancedGroup({ modelPath, poses }: { modelPath: string; poses: ConePose[] }) {
  const { scene } = useGLTF(modelPath)
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([])

  // Clone each geometry and bake its world matrix into it. Instancing ignores
  // the scene-graph transforms, so this keeps the GLB's Y-up conversion and
  // node offsets. We must clone, because useGLTF caches the geometry.
  const parts = useMemo<ConePart[]>(() => {
    scene.updateMatrixWorld(true)
    const collected: ConePart[] = []
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        const geometry = child.geometry.clone()
        geometry.applyMatrix4(child.matrixWorld)
        collected.push({ geometry, material: child.material })
      }
    })
    return collected
  }, [scene])

  // Dispose cloned geometries on unmount; materials belong to the cached GLTF.
  useEffect(() => {
    return () => {
      for (const part of parts) part.geometry.dispose()
    }
  }, [parts])

  const count = poses.length

  // Write each cone's live ENU pose to every primitive's InstancedMesh. The
  // ENU→three conversion already makes an upright cone stand up, so no model
  // correction is needed. (Kept before the early return for the Rules of Hooks.)
  useLayoutEffect(() => {
    if (count === 0) return
    for (let i = 0; i < count; i++) {
      enuPositionToThreeInto(poses[i].position, _tmpVec)
      enuQuatToThreeInto(poses[i].orientation, _tmpQuat)
      _tmpMat.compose(_tmpVec, _tmpQuat, _scale)
      for (const mesh of meshRefs.current) {
        mesh?.setMatrixAt(i, _tmpMat)
      }
    }
    for (const mesh of meshRefs.current) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true
    }
  }, [poses, count, parts])

  if (parts.length === 0 || count === 0) return null

  return (
    <>
      {parts.map((part, idx) => (
        <instancedMesh
          key={idx}
          ref={(m) => {
            meshRefs.current[idx] = m
          }}
          args={[part.geometry, part.material, count]}
          // The bounding sphere covers only one cone at the origin, so culling
          // would hide all cones once the origin leaves the view (e.g. chase cam).
          frustumCulled={false}
        />
      ))}
    </>
  )
}
