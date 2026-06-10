import { useMemo, memo } from 'react'
import * as THREE from 'three'

/**
 * Lines-only infinite grid, ported to R3F from THREE.InfiniteGridHelper
 * (Fyrestar, MIT). A single quad follows the camera and draws all lines in a
 * ShaderMaterial with fwidth, so there is no line geometry. It blends two
 * layers: a fine grid (size1) and a bolder coarse grid (size2).
 */

interface InfiniteGridProps {
  /** Spacing of fine grid lines in meters. Default: 1 */
  size1?: number
  /** Spacing of coarse grid lines in meters. Default: 5 */
  size2?: number
  /** Grid line color (CSS string). Default: '#6a6a6a' */
  color?: string
  /** Distance in meters at which the grid fully fades. Default: 200 */
  distance?: number
}

const vertexShader = /* glsl */ `
  varying vec3 vWorldPosition;
  uniform float uDistance;

  void main() {
    // position.xyz on a PlaneGeometry(2,2) gives XY in [-1,1], Z=0.
    // Swizzle to XZ so the plane lies flat on the ground (Y-up).
    vec3 pos = position.xzy * uDistance;
    // Shift the grid to follow the camera horizontally.
    pos.xz += cameraPosition.xz;
    vWorldPosition = pos;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vWorldPosition;
  uniform float uSize1;
  uniform float uSize2;
  uniform vec3 uColor;
  uniform float uDistance;

  float getGrid(float size) {
    vec2 r = vWorldPosition.xz / size;
    vec2 grid = abs(fract(r - 0.5) - 0.5) / fwidth(r);
    float line = min(grid.x, grid.y);
    return 1.0 - min(line, 1.0);
  }

  void main() {
    float d = 1.0 - min(
      distance(cameraPosition.xz, vWorldPosition.xz) / uDistance,
      1.0
    );
    float g1 = getGrid(uSize1); // fine
    float g2 = getGrid(uSize2); // coarse

    // Square (not cubic) fade, so the grid stays visible across the work area.
    float alpha = mix(g2, g1, g1) * pow(d, 2.0);
    gl_FragColor = vec4(uColor, alpha);
    // Fine lines keep a 0.75 opacity floor; coarse lines stay at full strength.
    gl_FragColor.a = mix(0.75 * gl_FragColor.a, gl_FragColor.a, g2);

    if (gl_FragColor.a <= 0.0) discard;
  }
`

export const InfiniteGrid = memo(function InfiniteGrid({
  size1 = 1,
  size2 = 5,
  color = '#6a6a6a',
  distance = 200,
}: InfiniteGridProps) {
  const uniforms = useMemo(
    () => ({
      uSize1: { value: size1 },
      uSize2: { value: size2 },
      uColor: { value: new THREE.Color(color) },
      uDistance: { value: distance },
    }),
    [size1, size2, color, distance],
  )

  return (
    <mesh frustumCulled={false} renderOrder={0}>
      <planeGeometry args={[2, 2, 1, 1]} />
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        extensions={{ derivatives: true } as any}
        transparent
        depthWrite={false}
        depthTest
        // The plane's front face points -Y after the position.xzy swizzle,
        // so render both sides — otherwise the grid is invisible from above.
        side={THREE.DoubleSide}
      />
    </mesh>
  )
})
