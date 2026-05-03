import { assertEquals } from "jsr:@std/assert@1";

import { decodeControlCommand, encodeControlCommand } from "../src/cdr.ts";

Deno.test("ControlCommand round-trips through ROS2 CDR serialization", () => {
  const msg = {
    header: {
      stamp: { sec: 1, nanosec: 2 },
      frame_id: "manual_controller",
    },
    throttle: 0.5,
    steering: -0.25,
    brake: 0,
  };
  const decoded = decodeControlCommand(encodeControlCommand(msg));
  assertEquals(decoded.header.stamp.sec, 1);
  assertEquals((decoded.header.stamp as unknown as { nsec: number }).nsec, 2);
  assertEquals(decoded.header.frame_id, "manual_controller");
  assertEquals(decoded.throttle, 0.5);
  assertEquals(decoded.steering, -0.25);
  assertEquals(decoded.brake, 0);
});
