import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { enuPositionToThree, enuPositionToThreeInto, enuQuatToThreeInto } from '@/components/three-d-visualization/coords'
import { yawFromQuat, type Quat } from '@/zenoh/types'

// Quaternion about the world-up axis (ROS ENU Z) for a given yaw in radians.
function yawQuat(yawRad: number): Quat {
  return { x: 0, y: 0, z: Math.sin(yawRad / 2), w: Math.cos(yawRad / 2) }
}

describe('three-d coords: ENU → three.js position mapping', () => {
  it('maps (x, y, z) to (x, z, -y)', () => {
    const v = enuPositionToThree({ x: 1, y: 2, z: 3 })
    expect([v.x, v.y, v.z]).toEqual([1, 3, -2])
  })

  it('writes the same mapping into an existing vector without allocating', () => {
    const out = new THREE.Vector3()
    const ret = enuPositionToThreeInto({ x: -4, y: 5, z: 6 }, out)
    expect(ret).toBe(out)
    expect([out.x, out.y, out.z]).toEqual([-4, 6, -5])
  })
})

describe('three-d coords: ENU → three.js orientation mapping', () => {
  it('reduces to the base frame-conversion quaternion for an identity orientation', () => {
    const out = new THREE.Quaternion()
    enuQuatToThreeInto({ x: 0, y: 0, z: 0, w: 1 }, out)
    expect([out.x, out.y, out.z, out.w]).toEqual([-Math.SQRT1_2, 0, 0, Math.SQRT1_2])
  })

  it('produces a unit quaternion for a unit input', () => {
    const out = new THREE.Quaternion()
    enuQuatToThreeInto(yawQuat(0.7), out)
    expect(out.length()).toBeCloseTo(1, 6)
  })

  it("maps the car's forward axis consistently with the position transform", () => {
    // Invariant: rotating the body-forward (+X) by the orientation and then
    // mapping the position must equal applying the three.js orientation to the
    // three.js forward (+X). This is what keeps the car model pointing the way
    // it actually drives.
    for (const yaw of [0.3, Math.PI / 2, -1.1]) {
      const qRos = yawQuat(yaw)
      const rosForwardWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(
        new THREE.Quaternion(qRos.x, qRos.y, qRos.z, qRos.w),
      )
      const expected = enuPositionToThree({
        x: rosForwardWorld.x,
        y: rosForwardWorld.y,
        z: rosForwardWorld.z,
      })

      const out = new THREE.Quaternion()
      enuQuatToThreeInto(qRos, out)
      const actual = new THREE.Vector3(1, 0, 0).applyQuaternion(out)

      expect(actual.x).toBeCloseTo(expected.x, 6)
      expect(actual.y).toBeCloseTo(expected.y, 6)
      expect(actual.z).toBeCloseTo(expected.z, 6)
    }
  })
})

describe('yawFromQuat', () => {
  it('returns 0 for the identity quaternion', () => {
    expect(yawFromQuat({ x: 0, y: 0, z: 0, w: 1 })).toBeCloseTo(0, 9)
  })

  it('recovers the yaw used to build the quaternion', () => {
    for (const yaw of [-Math.PI / 2, -0.3, 0.5, Math.PI / 2]) {
      expect(yawFromQuat(yawQuat(yaw))).toBeCloseTo(yaw, 9)
    }
  })
})
