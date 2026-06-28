import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'
import type { ThreeElements } from '@react-three/fiber'
import type { ConeColor, ConeData } from './types'
import { CONE_MODEL_URL } from './ConeModels'

type GroupProps = ThreeElements['group']

const INVALID_COLOR = '#ff4444'
// Scale of the highlighted-cone outline shell.
const OUTLINE_SCALE = 1.25

export function ConeMesh({
  cone,
  selected,
  dragging,
  scaleFactor = 1.0,
  ...props
}: { cone: ConeData; selected?: boolean; dragging?: boolean; scaleFactor?: number } & GroupProps) {
  const url = CONE_MODEL_URL[cone.color as ConeColor]
  const gltf = useGLTF(url)

  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])

  const hasOutline = !!(selected || dragging)

  const outlineScene = useMemo(() => {
    if (!hasOutline) return null
    const clone = gltf.scene.clone(true)
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = new THREE.MeshBasicMaterial({
          color: INVALID_COLOR,
          side: THREE.BackSide,
          depthTest: true,
          depthWrite: false,
        })
      }
    })
    return clone
  }, [gltf.scene, hasOutline])

  const uprightRotation: [number, number, number] = [-Math.PI / 2, 0, 0]

  return (
    <group {...props} rotation={uprightRotation} scale={[scaleFactor, scaleFactor, scaleFactor]}>
      <primitive object={scene} />
      {outlineScene && <primitive object={outlineScene} scale={OUTLINE_SCALE} />}
    </group>
  )
}

useGLTF.preload('/assets/cones/traffic-cone-mini-yellow.glb')
useGLTF.preload('/assets/cones/traffic-cone-mini-blue.glb')
useGLTF.preload('/assets/cones/traffic-cone-mini-orange.glb')
useGLTF.preload('/assets/cones/traffic-cone-big-orange.glb')
