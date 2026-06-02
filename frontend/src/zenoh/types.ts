export type ConnectionState = 'connecting' | 'connected' | 'live' | 'error'

// 3D primitives (match geometry_msgs/Point and geometry_msgs/Quaternion)
export type Vec3 = { x: number; y: number; z: number }
export type Quat = { x: number; y: number; z: number; w: number }
export type Pose3D = { position: Vec3; orientation: Quat }

// Car state: full odometry data preserved for display and Rerun encoding
export type CarDatum = {
  pose: Pose3D // geometry_msgs/Pose
  velocity: { linear: Vec3; angular: Vec3 } // geometry_msgs/Twist
  steeringAngleRad: number // float64
  stampLabel: string
  stampNs: bigint | null
}

// Controller probe telemetry (all signals from /fsds/testing_only/controller_probe)
export type ControllerProbeDatum = {
  crossTrackError: number
  headingError: number
  speedError: number
  lookaheadDistance: number
  pathCurvature: number
  arcLengthPosition: number
  currentSpeedMps: number
  targetSpeedMps: number
  steeringCmd: number
  steeringRawRad: number
  throttleCmd: number
  brakeCmd: number
  integrator: number
  longitudinalSaturated: boolean
  controllerMode: number
  stampNs: bigint | null
}

// Per-wheel states from the FSDS bridge (published at 100 Hz on /fsds/wheel_states)
export type WheelStatesDatum = {
  flRpm: number
  frRpm: number
  rlRpm: number
  rrRpm: number
  flRotationAngle: number
  frRotationAngle: number
  rlRotationAngle: number
  rrRotationAngle: number
  flSteeringAngle: number
  frSteeringAngle: number
  rlSteeringAngle: number
  rrSteeringAngle: number
  stampNs: bigint | null
}

// --- Computed helpers ---

export function yawFromQuat(q: Quat): number {
  const siny = 2 * (q.w * q.z + q.x * q.y)
  const cosy = 1 - 2 * (q.y * q.y + q.z * q.z)
  return Math.atan2(siny, cosy)
}
