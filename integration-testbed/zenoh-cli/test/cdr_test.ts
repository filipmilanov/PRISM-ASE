import { assertEquals } from "jsr:@std/assert@1";

import { getReader, getWriter } from "../src/cdr.ts";

Deno.test("CarState round-trips through writer and reader", () => {
  const writer = getWriter("prism_msgs/CarState");
  const reader = getReader("prism_msgs/CarState");

  const original = {
    header: { stamp: { sec: 1234, nanosec: 5678 }, frame_id: "map" },
    pose: {
      position: { x: 1.5, y: -2.25, z: 0 },
      orientation: { x: 0, y: 0, z: 0, w: 1 },
    },
    velocity: {
      linear: { x: 3.0, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: 0.1 },
    },
    current_steering_angle: 0.05,
  };

  const bytes = writer.writeMessage(original);
  const decoded = reader.readMessage(bytes) as typeof original;

  assertEquals(decoded.header.frame_id, "map");
  assertEquals(decoded.header.stamp.sec, 1234);
  assertEquals(decoded.pose.position.x, 1.5);
  assertEquals(decoded.velocity.linear.x, 3.0);
  assertEquals(decoded.velocity.angular.z, 0.1);
  assertEquals(decoded.current_steering_angle, 0.05);
});

Deno.test("SetParameters request round-trips with XCDR1 encapsulation", () => {
  const writer = getWriter("prism_msgs/SetParameters_Request");
  const reader = getReader("prism_msgs/SetParameters_Request");

  const original = {
    auth_token: "secret",
    parameters: [{
      name: "lookahead",
      value: {
        type: 3,
        bool_value: false,
        integer_value: 0n,
        double_value: 1.8,
        string_value: "",
        byte_array_value: new Uint8Array(),
        bool_array_value: [],
        integer_array_value: [],
        double_array_value: [],
        string_array_value: [],
      },
    }],
  };

  const bytes = writer.writeMessage(original);
  const decoded = reader.readMessage(bytes) as typeof original;

  assertEquals(Array.from(bytes.slice(0, 4)), [0x00, 0x01, 0x00, 0x00]);
  assertEquals(decoded.auth_token, "secret");
  assertEquals(decoded.parameters[0]?.name, "lookahead");
  assertEquals(decoded.parameters[0]?.value.double_value, 1.8);
});

Deno.test("GetParameters request uses XCDR1 encapsulation", () => {
  const payload = {
    auth_token: "",
    names: ["lookahead"],
  };
  const bytes = getWriter("prism_msgs/GetParameters_Request").writeMessage(payload);
  const decoded = getReader("prism_msgs/GetParameters_Request").readMessage(
    bytes,
  ) as typeof payload;
  assertEquals(Array.from(bytes.slice(0, 4)), [0x00, 0x01, 0x00, 0x00]);
  assertEquals(decoded, payload);
});

Deno.test("DescribeParameters request uses XCDR1 encapsulation", () => {
  const payload = {
    auth_token: "",
    names: ["lookahead"],
  };
  const bytes = getWriter("prism_msgs/DescribeParameters_Request").writeMessage(payload);
  const decoded = getReader("prism_msgs/DescribeParameters_Request").readMessage(
    bytes,
  ) as typeof payload;
  assertEquals(Array.from(bytes.slice(0, 4)), [0x00, 0x01, 0x00, 0x00]);
  assertEquals(decoded, payload);
});
