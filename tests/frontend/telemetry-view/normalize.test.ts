import { describe, it, expect } from 'vitest'
import {
  normalizeOdometry,
  normalizeControlCommand,
  normalizeExtraInfo,
  normalizeControllerProbe,
  normalizeWheelStates,
  formatRosStamp,
  rosStampToNanoseconds,
} from '@/zenoh/normalize'

// A well-formed nav_msgs/Odometry-shaped record (pose+twist are doubly nested).
function odomMessage() {
  return {
    header: { stamp: { sec: 12, nanosec: 500 } },
    pose: {
      pose: {
        position: { x: 1, y: 2, z: 3 },
        orientation: { x: 0, y: 0, z: 0, w: 1 },
      },
    },
    twist: {
      twist: {
        linear: { x: 4, y: 5, z: 0 },
        angular: { x: 0, y: 0, z: 0.2 },
      },
    },
  }
}

describe('normalizeOdometry', () => {
  it('flattens the doubly-nested pose and twist', () => {
    const d = normalizeOdometry(odomMessage())
    expect(d.pose.position).toEqual({ x: 1, y: 2, z: 3 })
    expect(d.pose.orientation).toEqual({ x: 0, y: 0, z: 0, w: 1 })
    expect(d.velocity.linear).toEqual({ x: 4, y: 5, z: 0 })
    expect(d.velocity.angular.z).toBe(0.2)
  })

  it('defaults angular velocity to zero when the twist omits it', () => {
    const msg = odomMessage()
    delete (msg.twist.twist as Record<string, unknown>).angular
    const d = normalizeOdometry(msg)
    expect(d.velocity.angular).toEqual({ x: 0, y: 0, z: 0 })
  })

  it('carries the header stamp through to label and nanoseconds', () => {
    const d = normalizeOdometry(odomMessage())
    expect(d.stampLabel).toBe('12.000000500')
    expect(d.stampNs).toBe(12_000_000_500n)
  })

  it('throws on a structurally invalid message (missing pose)', () => {
    expect(() => normalizeOdometry({ twist: {} })).toThrow()
  })
})

describe('normalizeControlCommand', () => {
  it('extracts throttle / steering / brake', () => {
    const cmd = normalizeControlCommand({ throttle: 0.8, steering: -0.2, brake: 0 })
    expect(cmd).toMatchObject({ throttle: 0.8, steering: -0.2, brake: 0 })
  })
})

describe('normalizeExtraInfo', () => {
  it('extracts the lap and knocked-cone (DOO) counters', () => {
    expect(normalizeExtraInfo({ laps: 3, doo_counter: 2 })).toEqual({ laps: 3, dooCounter: 2 })
  })

  it('throws when a required counter is missing or non-finite', () => {
    expect(() => normalizeExtraInfo({ laps: 3 })).toThrow()
  })
})

describe('normalizeControllerProbe', () => {
  // Only the snake_case → camelCase mapping and the stamp matter here.
  function probeMessage() {
    return {
      header: { stamp: { sec: 1, nanosec: 2 } },
      cross_track_error: 0.1,
      heading_error: 0.2,
      speed_error: 0.3,
      lookahead_distance: 4,
      path_curvature: 0.05,
      arc_length_position: 12,
      current_speed_mps: 5,
      target_speed_mps: 6,
      steering_cmd: 0.4,
      steering_raw_rad: 0.41,
      throttle_cmd: 0.7,
      brake_cmd: 0,
      integrator: 0.01,
      longitudinal_saturated: true,
      controller_mode: 2,
    }
  }

  it('maps every probe signal and carries the stamp through', () => {
    const probe = normalizeControllerProbe(probeMessage())
    expect(probe).toMatchObject({
      crossTrackError: 0.1,
      headingError: 0.2,
      lookaheadDistance: 4,
      currentSpeedMps: 5,
      targetSpeedMps: 6,
      longitudinalSaturated: true,
      controllerMode: 2,
    })
    expect(probe.stampNs).toBe(1_000_000_002n)
  })

  it('throws when a boolean field carries the wrong type', () => {
    const msg = { ...probeMessage(), longitudinal_saturated: 1 }
    expect(() => normalizeControllerProbe(msg)).toThrow()
  })
})

describe('normalizeWheelStates', () => {
  it('maps the four-corner RPM / angle fields', () => {
    const msg = {
      header: { stamp: { sec: 0, nanosec: 0 } },
      fl_rpm: 10, fr_rpm: 11, rl_rpm: 12, rr_rpm: 13,
      fl_rotation_angle: 0.1, fr_rotation_angle: 0.2, rl_rotation_angle: 0.3, rr_rotation_angle: 0.4,
      fl_steering_angle: 0.01, fr_steering_angle: 0.02, rl_steering_angle: 0, rr_steering_angle: 0,
    }
    const wheels = normalizeWheelStates(msg)
    expect(wheels).toMatchObject({ flRpm: 10, frRpm: 11, rlRpm: 12, rrRpm: 13, flRotationAngle: 0.1 })
    expect(wheels.stampNs).toBe(0n)
  })
})

describe('ROS time stamp helpers', () => {
  it('zero-pads nanoseconds in the formatted label', () => {
    expect(formatRosStamp({ sec: 7, nanosec: 42 })).toBe('7.000000042')
  })

  it('converts a stamp to total nanoseconds', () => {
    expect(rosStampToNanoseconds({ sec: 2, nanosec: 5 })).toBe(2_000_000_005n)
  })

  it('returns null for a negative / nonsensical stamp', () => {
    expect(rosStampToNanoseconds({ sec: -1, nanosec: 0 })).toBeNull()
  })

  it('accepts the legacy nsec field name', () => {
    expect(rosStampToNanoseconds({ sec: 1, nsec: 1 })).toBe(1_000_000_001n)
  })
})
