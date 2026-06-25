import * as THREE from 'three'

/**
 * Shared, smoothed car pose in three.js space. Both the car mesh and the chase
 * camera read this so they stay perfectly in sync. `valid` is false until the
 * first odometry sample (and again whenever the source pose disappears, e.g.
 * during a reset) so the next sample snaps instead of sliding.
 */
export interface CarRenderPose {
  position: THREE.Vector3
  quaternion: THREE.Quaternion
  valid: boolean
}

export function createCarRenderPose(): CarRenderPose {
  return { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), valid: false }
}
