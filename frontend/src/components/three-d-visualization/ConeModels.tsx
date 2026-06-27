import { useMemo, useLayoutEffect, useRef, useEffect, memo } from 'react'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import { enuPositionToThreeInto, enuQuatToThreeInto } from './coords'
import type { Quat, Vec3 } from '../../zenoh/types'
import {
  FS_CONE_COLOR_BLUE,
  FS_CONE_COLOR_YELLOW,
  FS_CONE_COLOR_ORANGE_BIG,
  FS_CONE_COLOR_ORANGE_SMALL,
} from '../../constants'
/** A single cone from the track message. */
export interface ConeDatum {
  /** Live FSDS physics pose, used for rendering knocked/moved cones. */
  position: Vec3
  /** Static track-definition position, used for identity and optimizer track JSON. */
  startingPosition: Vec3
  /** Live FSDS physics orientation — cones can be tipped over. */
  orientation: Quat
  color: number
}

/** Subset of ConeDatum used for instanced rendering (live pose only). */
type ConePose = Pick<ConeDatum, 'position' | 'orientation'>

interface ConeModelsProps {
  cones: ConeDatum[]
}

/** Model paths keyed by cone color enum value. */
const CONE_MODEL_PATHS: Record<number, string> = {
  [FS_CONE_COLOR_BLUE]: '/models/traffic-cone-mini-blue.min.glb',
  [FS_CONE_COLOR_YELLOW]: '/models/traffic-cone-mini-yellow.min.glb',
  [FS_CONE_COLOR_ORANGE_BIG]: '/models/traffic-cone-big-orange.min.glb',
  [FS_CONE_COLOR_ORANGE_SMALL]: '/models/traffic-cone-mini-orange.min.glb',
}

const SUPPORTED_COLORS = [
  FS_CONE_COLOR_BLUE,
  FS_CONE_COLOR_YELLOW,
  FS_CONE_COLOR_ORANGE_BIG,
  FS_CONE_COLOR_ORANGE_SMALL,
] as const

/** Renders all track cones, instanced and partitioned by color. */
export const ConeModels = memo(function ConeModels({ cones }: ConeModelsProps) {
  // Partition cones by color (stable array identity when data unchanged).
  const partitioned = useMemo(() => {
    const byColor: Record<number, ConePose[]> = {
      [FS_CONE_COLOR_BLUE]: [],
      [FS_CONE_COLOR_YELLOW]: [],
      [FS_CONE_COLOR_ORANGE_BIG]: [],
      [FS_CONE_COLOR_ORANGE_SMALL]: [],
    }
    for (const cone of cones) {
      if (cone.color in byColor) {
        // Push directly: we only read position/orientation, no wrapper needed.
        byColor[cone.color].push(cone)
      }
      // UNKNOWN / unrecognized colors are skipped.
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
})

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

const ConeInstancedGroup = memo(function ConeInstancedGroup({
  modelPath,
  poses,
}: {
  modelPath: string
  poses: ConePose[]
}) {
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

  // Compute a bounding sphere that covers all cone positions. The default bounding
  // sphere for an instanced mesh only covers a single instance at the origin, which
  // would cause frustum culling to incorrectly hide cones when the origin leaves
  // the view. With a correct bounding sphere we can safely enable frustum culling.
  const boundingSphere = useMemo(() => {
    if (count === 0) return null
    const bbox = new THREE.Box3()
    const points: THREE.Vector3[] = []
    for (let i = 0; i < count; i++) {
      points.push(enuPositionToThreeInto(poses[i].position, new THREE.Vector3()))
    }
    bbox.setFromPoints(points)
    const sphere = new THREE.Sphere()
    bbox.getBoundingSphere(sphere)
    return sphere
  }, [count, poses])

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
      if (mesh) {
        mesh.instanceMatrix.needsUpdate = true
        if (boundingSphere) {
          mesh.boundingSphere = boundingSphere
          mesh.frustumCulled = false
        }
      }
    }
  }, [poses, count, parts, boundingSphere])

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
          frustumCulled={false}
        />
      ))}
    </>
  )
})
