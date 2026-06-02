import * as THREE from 'three'
import type { Vec3, Quat } from '../../zenoh/types'

/**
 * −90° rotation about X. It maps ROS ENU (X=East, Y=North, Z=Up) to
 * three.js (X=right, Y=up, Z=toward viewer).
 *
 * This must match `enuPositionToThree` ((x,y,z) → (x,z,-y)), which is the
 * same −90° rotation — so the x term is negative. A +90° value would not
 * match the position mapping and would flip the yaw.
 */
const Q_ROS_TO_THREE = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)

// Reusable temp objects to avoid per-call allocation.
const _tmpVec = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()

/** ROS ENU position → three.js. Mapping: (x, y, z) → (x, z, -y). */
export function enuPositionToThree(rosPos: Vec3): THREE.Vector3 {
  return new THREE.Vector3(rosPos.x, rosPos.z, -rosPos.y)
}

/** As `enuPositionToThree`, writing into an existing Vector3. */
export function enuPositionToThreeInto(rosPos: Vec3, out: THREE.Vector3): THREE.Vector3 {
  return out.set(rosPos.x, rosPos.z, -rosPos.y)
}

/** ROS ENU orientation → three.js: q_three = Q_ROS_TO_THREE * q_ros. */
export function enuQuatToThree(rosQuat: Quat): THREE.Quaternion {
  const qRos = new THREE.Quaternion(rosQuat.x, rosQuat.y, rosQuat.z, rosQuat.w)
  _tmpQuat.copy(Q_ROS_TO_THREE).multiply(qRos)
  return _tmpQuat.clone()
}

/** As `enuQuatToThree`, writing into an existing Quaternion. */
export function enuQuatToThreeInto(rosQuat: Quat, out: THREE.Quaternion): THREE.Quaternion {
  return out.copy(Q_ROS_TO_THREE).multiply(_tmpQuat.set(rosQuat.x, rosQuat.y, rosQuat.z, rosQuat.w))
}

/**
 * Forward unit vector of a ROS orientation in three.js. The body frame is
 * FLU (X=forward), and ROS body X becomes three.js +X after the conversion.
 */
export function forwardDirectionInThree(rosQuat: Quat): THREE.Vector3 {
  const q = enuQuatToThree(rosQuat)
  return _tmpVec.set(1, 0, 0).applyQuaternion(q).normalize()
}
