import { describe, it, expect } from 'vitest'
import {
  normalizeOdometry,
  normalizeControlCommand,
  normalizeExtraInfo,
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
