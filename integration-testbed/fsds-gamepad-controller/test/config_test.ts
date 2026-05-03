import { assertEquals } from "jsr:@std/assert@1";

import { buildConfig } from "../src/config.ts";

Deno.test("buildConfig applies environment mapping overrides", async () => {
  const previous = {
    deadman: Deno.env.get("DEADMAN_BUTTON"),
    brake: Deno.env.get("BRAKE_BUTTON"),
    steering: Deno.env.get("STEERING_AXIS"),
    throttle: Deno.env.get("THROTTLE_AXIS"),
    brakeAxis: Deno.env.get("BRAKE_AXIS"),
    deadzone: Deno.env.get("STEERING_DEADZONE"),
    required: Deno.env.get("DEADMAN_REQUIRED"),
  };
  try {
    Deno.env.set("DEADMAN_BUTTON", "3");
    Deno.env.set("BRAKE_BUTTON", "4");
    Deno.env.set("STEERING_AXIS", "1");
    Deno.env.set("THROTTLE_AXIS", "6");
    Deno.env.set("BRAKE_AXIS", "7");
    Deno.env.set("STEERING_DEADZONE", "0.2");
    Deno.env.set("DEADMAN_REQUIRED", "false");

    const config = await buildConfig({});
    assertEquals(config.mapping.deadmanButton, 3);
    assertEquals(config.mapping.brakeButton, 4);
    assertEquals(config.mapping.steeringAxis, 1);
    assertEquals(config.mapping.throttleAxis, 6);
    assertEquals(config.mapping.brakeAxis, 7);
    assertEquals(config.mapping.steeringDeadzone, 0.2);
    assertEquals(config.mapping.deadmanRequired, false);
  } finally {
    restoreEnv("DEADMAN_BUTTON", previous.deadman);
    restoreEnv("BRAKE_BUTTON", previous.brake);
    restoreEnv("STEERING_AXIS", previous.steering);
    restoreEnv("THROTTLE_AXIS", previous.throttle);
    restoreEnv("BRAKE_AXIS", previous.brakeAxis);
    restoreEnv("STEERING_DEADZONE", previous.deadzone);
    restoreEnv("DEADMAN_REQUIRED", previous.required);
  }
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) Deno.env.delete(name);
  else Deno.env.set(name, value);
}
