import { useRef, Suspense } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import Box from '@mui/material/Box'
import { InfiniteGrid } from './InfiniteGrid'
import { CarModel } from './CarModel'
import { ConeModels, type ConeDatum } from './ConeModels'
import { LoadingSpinner } from './LoadingSpinner'
import { CameraController, type CameraControllerHandle } from './CameraController'
import { CameraToggleHUD } from './CameraToggleHUD'
import type { Pose3D } from '../../zenoh/types'

interface ThreeDSceneProps {
  carPose: Pose3D | null
  cones: ConeDatum[]
}

const SCENE_BG = '#262a30'

export function ThreeDScene({ carPose, cones }: ThreeDSceneProps) {
  const cameraRef = useRef<CameraControllerHandle>(null)

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        height: '100%',
        bgcolor: SCENE_BG,
      }}
    >
      <Canvas
        gl={{
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        camera={{ position: [50, 30, 50], fov: 60, near: 0.1, far: 1000 }}
        style={{ background: SCENE_BG }}
      >
        {/* Defer all rendering until GLB assets are loaded. */}
        <Suspense fallback={<LoadingSpinner />}>
          <fog attach="fog" args={[SCENE_BG, 90, 220]} />

          <hemisphereLight args={['#cdd6e6', '#4a4a52', 1.0]} />
          <directionalLight position={[60, 100, 40]} intensity={1.6} />
          <ambientLight intensity={0.35} />

          <group position={[0, -0.02, 0]}>
            <InfiniteGrid size1={1} size2={5} color="#9aa3b2" distance={200} />
          </group>

          <ContactShadows
            position={[0, 0, 0]}
            scale={200}
            far={20}
            blur={2.5}
            opacity={0.45}
            color="#000000"
            resolution={1024}
          />

          <ConeModels cones={cones} />
          <CarModel carPose={carPose} />

          <CameraController ref={cameraRef} carPose={carPose} />
        </Suspense>
      </Canvas>

      <CameraToggleHUD cameraRef={cameraRef} />
    </Box>
  )
}
