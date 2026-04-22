import { assertEquals, assertThrows } from "jsr:@std/assert@1";

import {
  formatRosStamp,
  normalizeCarState,
  normalizeCones,
  normalizeGlobalPath,
  yawFromQuaternion,
} from "../src/normalize.ts";

Deno.test("yawFromQuaternion decodes a quarter turn", () => {
  const yaw = yawFromQuaternion({
    z: Math.sin(Math.PI / 4),
    w: Math.cos(Math.PI / 4),
  });
  assertEquals(Math.round(yaw * 1000), Math.round((Math.PI / 2) * 1000));
});

Deno.test("normalizeCones extracts cone positions and colors", () => {
  const cones = normalizeCones({
    cones: [
      { pose: { position: { x: 1.5, y: -2.0 } }, color: 1 },
      { pose: { position: { x: 3.5, y: 4.25 } }, color: 2 },
    ],
  });
  assertEquals(cones, [
    { x: 1.5, y: -2.0, color: 1 },
    { x: 3.5, y: 4.25, color: 2 },
  ]);
});

Deno.test("normalizeGlobalPath extracts path samples", () => {
  const path = normalizeGlobalPath({
    poses: [
      { pose: { position: { x: 0, y: 0 } } },
      { pose: { position: { x: 1, y: 2 } } },
    ],
  });
  assertEquals(path, [
    { x: 0, y: 0 },
    { x: 1, y: 2 },
  ]);
});

Deno.test("normalizeCarState extracts speed, yaw, and stamp", () => {
  const car = normalizeCarState({
    header: { stamp: { sec: 12, nanosec: 340000000 } },
    pose: {
      position: { x: 4.0, y: 5.0 },
      orientation: { z: Math.sin(Math.PI / 8), w: Math.cos(Math.PI / 8) },
    },
    velocity: { linear: { x: 6.5 } },
  });
  assertEquals(car.x, 4.0);
  assertEquals(car.y, 5.0);
  assertEquals(car.speed, 6.5);
  assertEquals(car.stampLabel, "12.340000000");
  assertEquals(Math.round(car.yaw * 1000), Math.round((Math.PI / 4) * 1000));
});

Deno.test("formatRosStamp accepts nsec fallback", () => {
  assertEquals(formatRosStamp({ sec: 3, nsec: 17 }), "3.000000017");
});

Deno.test("normalizeCarState rejects malformed messages", () => {
  assertThrows(() => normalizeCarState({}), Error, "expected object at carstate.pose");
});
