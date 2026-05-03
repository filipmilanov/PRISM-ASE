import { describe, expect, it } from "vitest";

import { SceneState } from "./sceneState";

describe("SceneState", () => {
  it("suppresses duplicate cone and centerline geometry", () => {
    const state = new SceneState();
    const cones = [{ x: 1, y: 2, color: 1, confidence: 0.9 }];
    const path = [{ x: 0, y: 0 }, { x: 1, y: 1 }];

    expect(state.apply({ type: "cones", cones, stampNs: null }).changed).toBe(true);
    expect(state.apply({ type: "cones", cones: [{ x: 1.00001, y: 2.00001, color: 1, confidence: 0.9 }], stampNs: null }).changed).toBe(false);
    expect(state.apply({ type: "centerline", path, stampNs: null }).changed).toBe(true);
    expect(state.apply({ type: "centerline", path: [{ x: 0, y: 0 }, { x: 1.00001, y: 1.00001 }], stampNs: null }).changed).toBe(false);
  });

  it("suppresses exact duplicate car stamps", () => {
    const state = new SceneState();
    const car = {
      x: 1,
      y: 2,
      yaw: 3,
      speedMps: 4,
      yawRateRadS: 5,
      steeringAngleRad: 6,
      stampLabel: "1.000000000",
      stampNs: 1_000_000_000n,
    };

    expect(state.apply({ type: "car", car }).changed).toBe(true);
    expect(state.apply({ type: "car", car }).changed).toBe(false);
  });
});
