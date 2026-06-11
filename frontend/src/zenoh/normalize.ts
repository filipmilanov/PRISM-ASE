import type { CarDatum, ControllerProbeDatum, WheelStatesDatum, Quat, Vec3 } from './types'
import { NANOSECONDS_PER_SECOND } from '../constants'

type StampLike = {
  sec?: number
  nanosec?: number
  nsec?: number
}

type MessageRecord = Record<string, unknown>

function vec3FromRecord(record: MessageRecord | null): Vec3 {
  if (!record) {
    return { x: 0, y: 0, z: 0 }
  }
  return {
    x: numberField(record, 'x'),
    y: numberField(record, 'y'),
    z: numberField(record, 'z'),
  }
}

function quatFromRecord(record: MessageRecord | null): Quat {
  if (!record) {
    return { x: 0, y: 0, z: 0, w: 1 }
  }
  return {
    x: optionalNumberField(record, 'x') ?? 0,
    y: optionalNumberField(record, 'y') ?? 0,
    z: optionalNumberField(record, 'z') ?? 0,
    w: optionalNumberField(record, 'w') ?? 1,
  }
}

export function normalizeOdometry(message: MessageRecord): CarDatum {
  const poseWithCov = asRecord(message.pose, 'odom.pose')
  const pose = asRecord(poseWithCov.pose, 'odom.pose.pose')
  const position = vec3FromRecord(asRecord(pose.position, 'odom.pose.pose.position'))
  const orientation = quatFromRecord(asRecord(pose.orientation, 'odom.pose.pose.orientation'))

  const twistWithCov = asRecord(message.twist, 'odom.twist')
  const twist = asRecord(twistWithCov.twist, 'odom.twist.twist')
  const linear = vec3FromRecord(asRecord(twist.linear, 'odom.twist.twist.linear'))
  const angular = asOptionalRecord(twist.angular)

  const stamp = asOptionalRecord(asOptionalRecord(message.header)?.stamp)

  return {
    pose: { position, orientation },
    velocity: {
      linear,
      angular: {
        x: angular ? numberField(angular, 'x') : 0,
        y: angular ? numberField(angular, 'y') : 0,
        z: angular ? numberField(angular, 'z') : 0,
      },
    },
    steeringAngleRad: 0,
    stampLabel: stamp ? formatRosStamp(stamp) : 'n/a',
    stampNs: stamp ? rosStampToNanoseconds(stamp) : null,
  }
}

export function normalizeControlCommand(message: MessageRecord): {
  throttle: number
  steering: number
  brake: number
  stampNs: bigint | null
} {
  const stamp = asOptionalRecord(asOptionalRecord(message.header)?.stamp)
  return {
    throttle: numberField(message, 'throttle'),
    steering: numberField(message, 'steering'),
    brake: numberField(message, 'brake'),
    stampNs: stamp ? rosStampToNanoseconds(stamp) : null,
  }
}

export function normalizeExtraInfo(message: MessageRecord): {
  dooCounter: number
  laps: number
} {
  return {
    dooCounter: numberField(message, 'doo_counter'),
    laps: numberField(message, 'laps'),
  }
}

export function normalizeControllerProbe(message: MessageRecord): ControllerProbeDatum {
  const stamp = asOptionalRecord(asOptionalRecord(message.header)?.stamp)
  return {
    crossTrackError: numberField(message, 'cross_track_error'),
    headingError: numberField(message, 'heading_error'),
    speedError: numberField(message, 'speed_error'),
    lookaheadDistance: numberField(message, 'lookahead_distance'),
    pathCurvature: numberField(message, 'path_curvature'),
    arcLengthPosition: numberField(message, 'arc_length_position'),
    currentSpeedMps: numberField(message, 'current_speed_mps'),
    targetSpeedMps: numberField(message, 'target_speed_mps'),
    steeringCmd: numberField(message, 'steering_cmd'),
    steeringRawRad: numberField(message, 'steering_raw_rad'),
    throttleCmd: numberField(message, 'throttle_cmd'),
    brakeCmd: numberField(message, 'brake_cmd'),
    integrator: numberField(message, 'integrator'),
    longitudinalSaturated: booleanField(message, 'longitudinal_saturated'),
    controllerMode: numberField(message, 'controller_mode'),
    stampNs: stamp ? rosStampToNanoseconds(stamp) : null,
  }
}

export function normalizeWheelStates(message: MessageRecord): WheelStatesDatum {
  const stamp = asOptionalRecord(asOptionalRecord(message.header)?.stamp)
  return {
    flRpm: numberField(message, 'fl_rpm'),
    frRpm: numberField(message, 'fr_rpm'),
    rlRpm: numberField(message, 'rl_rpm'),
    rrRpm: numberField(message, 'rr_rpm'),
    flRotationAngle: numberField(message, 'fl_rotation_angle'),
    frRotationAngle: numberField(message, 'fr_rotation_angle'),
    rlRotationAngle: numberField(message, 'rl_rotation_angle'),
    rrRotationAngle: numberField(message, 'rr_rotation_angle'),
    flSteeringAngle: numberField(message, 'fl_steering_angle'),
    frSteeringAngle: numberField(message, 'fr_steering_angle'),
    rlSteeringAngle: numberField(message, 'rl_steering_angle'),
    rrSteeringAngle: numberField(message, 'rr_steering_angle'),
    stampNs: stamp ? rosStampToNanoseconds(stamp) : null,
  }
}

export function formatRosStamp(stamp: StampLike): string {
  const sec = stamp.sec ?? 0
  const nanosec = stamp.nanosec ?? stamp.nsec ?? 0
  return `${sec}.${String(nanosec).padStart(9, '0')}`
}

export function rosStampToNanoseconds(stamp: StampLike): bigint | null {
  const sec = stamp.sec ?? 0
  const nanosec = stamp.nanosec ?? stamp.nsec ?? 0
  if (!Number.isFinite(sec) || !Number.isFinite(nanosec) || sec < 0 || nanosec < 0) {
    return null
  }
  return BigInt(Math.trunc(sec)) * BigInt(NANOSECONDS_PER_SECOND) + BigInt(Math.trunc(nanosec))
}

function asRecord(value: unknown, path: string): MessageRecord {
  if (!value || typeof value !== 'object') {
    throw new Error(`expected object at ${path}`)
  }
  return value as MessageRecord
}

function asOptionalRecord(value: unknown): MessageRecord | null {
  return value && typeof value === 'object' ? (value as MessageRecord) : null
}

function numberField(record: MessageRecord, key: string): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`expected finite number at '${key}'`)
  }
  return value
}

function booleanField(record: MessageRecord, key: string): boolean {
  const value = record[key]
  if (typeof value !== 'boolean') {
    throw new Error(`expected boolean at '${key}'`)
  }
  return value
}

function optionalNumberField(record: MessageRecord, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
