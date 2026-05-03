import { describe, expect, it } from "vitest";

import { formatRosStamp, normalizeCarState, normalizeCones, normalizeGlobalPath, rosStampToNanoseconds, yawFromQuaternion } from "./normalize";

describe("normalize", () => {
  it("converts quaternion orientation to yaw", () => {
    const yaw = Math.PI / 2;
    expect(yawFromQuaternion({ z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) })).toBeCloseTo(yaw);
  });

  it("formats ROS stamps and converts them to nanoseconds", () => {
    const stamp = { sec: 12, nanosec: 345 };
    expect(formatRosStamp(stamp)).toBe("12.000000345");
    expect(rosStampToNanoseconds(stamp)).toBe(12_000_000_345n);
  });

  it("normalizes cones", () => {
    expect(normalizeCones({
      cones: [{
        pose: { position: { x: 1, y: 2 } },
        color: 1,
        confidence: 0.75,
      }],
    })).toEqual([{ x: 1, y: 2, color: 1, confidence: 0.75 }]);
  });

  it("normalizes global path", () => {
    expect(normalizeGlobalPath({
      poses: [
        { pose: { position: { x: 1, y: 2 } } },
        { pose: { position: { x: 3, y: 4 } } },
      ],
    })).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  });

  it("normalizes car state telemetry", () => {
    const car = normalizeCarState({
      header: { stamp: { sec: 4, nanosec: 5 } },
      pose: {
        position: { x: 6, y: 7 },
        orientation: { z: 0, w: 1 },
      },
      velocity: {
        linear: { x: 8 },
        angular: { z: 9 },
      },
      current_steering_angle: 0.25,
    });

    expect(car).toMatchObject({
      x: 6,
      y: 7,
      yaw: 0,
      speedMps: 8,
      yawRateRadS: 9,
      steeringAngleRad: 0.25,
      stampLabel: "4.000000005",
      stampNs: 4_000_000_005n,
    });
  });
});
