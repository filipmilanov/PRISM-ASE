import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createCarRenderPose } from '@/components/three-d-visualization/carRenderPose'

describe('carRenderPose: createCarRenderPose', () => {
  it('starts as invalid (no odometry received yet)', () => {
    expect(createCarRenderPose().valid).toBe(false)
  })

  it('position initializes to the origin', () => {
    const pose = createCarRenderPose()
    expect(pose.position.equals(new THREE.Vector3(0, 0, 0))).toBe(true)
  })

  it('quaternion initializes to the identity', () => {
    const pose = createCarRenderPose()
    expect(pose.quaternion.equals(new THREE.Quaternion(0, 0, 0, 1))).toBe(true)
  })

  it('returns independent instances (mutating one does not affect another)', () => {
    const a = createCarRenderPose()
    const b = createCarRenderPose()
    a.position.set(5, 10, 15)
    a.valid = true
    expect(b.position.equals(new THREE.Vector3(0, 0, 0))).toBe(true)
    expect(b.valid).toBe(false)
  })
})
