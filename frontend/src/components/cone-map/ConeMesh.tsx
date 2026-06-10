import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import type { ThreeElements } from '@react-three/fiber'
import type { ConeColor, ConeData } from './types'
import { CONE_MODEL_URL } from './ConeModels'

type GroupProps = ThreeElements['group']

export function ConeMesh({
  cone,
  selected,
  ...props
}: { cone: ConeData; selected: boolean } & GroupProps) {
  const url = CONE_MODEL_URL[cone.color as ConeColor]
  const gltf = useGLTF(url)

  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])

  const uprightRotation: [number, number, number] = [-Math.PI / 2, 0, 0]

  return (
    <group {...props} rotation={uprightRotation}>
      <primitive object={scene} />
      {selected ? (
        <mesh position={[0, 0, 0.65]}>
          <sphereGeometry args={[0.08, 16, 16]} />
          <meshStandardMaterial color="#ff2d2d" />
        </mesh>
      ) : null}
    </group>
  )
}

useGLTF.preload('/assets/cones/traffic-cone-mini-yellow.glb')
useGLTF.preload('/assets/cones/traffic-cone-mini-blue.glb')
useGLTF.preload('/assets/cones/traffic-cone-mini-orange.glb')
useGLTF.preload('/assets/cones/traffic-cone-big-orange.glb')
