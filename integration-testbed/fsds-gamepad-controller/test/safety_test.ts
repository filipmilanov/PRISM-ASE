import { assertEquals } from "jsr:@std/assert@1";

import { emptyJoystickState } from "../src/gamepad-linux.ts";
import { commandFromState, normalizeAxis, normalizeTrigger } from "../src/safety.ts";
import { GamepadMapping } from "../src/types.ts";

const mapping: GamepadMapping = {
  steeringAxis: 0,
  throttleAxis: 5,
  brakeAxis: 2,
  deadmanButton: 0,
  brakeButton: 1,
  steeringDeadzone: 0.05,
  deadmanRequired: true,
};

Deno.test("normalization maps axes and triggers into command ranges", () => {
  assertEquals(normalizeAxis(32767), 1);
  assertEquals(normalizeAxis(-32767), -1);
  assertEquals(normalizeTrigger(-32767), 0);
  assertEquals(normalizeTrigger(32767), 1);
});

Deno.test("deadman release forces safe stop", () => {
  const state = emptyJoystickState(1000);
  const cmd = commandFromState(state, mapping, 1000, 250);
  assertEquals(cmd.throttle, 0);
  assertEquals(cmd.brake, 1);
  assertEquals(cmd.safeStopReason, "deadman_released");
});

Deno.test("active deadman maps throttle steering and brake", () => {
  const state = emptyJoystickState(1000);
  state.buttons.set(0, true);
  state.axes.set(0, 32767);
  state.axes.set(5, 32767);
  state.axes.set(2, -32767);
  const cmd = commandFromState(state, mapping, 1000, 250);
  assertEquals(cmd.deadman, true);
  assertEquals(cmd.steering, 1);
  assertEquals(cmd.throttle, 1);
  assertEquals(cmd.brake, 0);
  assertEquals(cmd.safeStopReason, null);
});

Deno.test("brake button overrides active controls", () => {
  const state = emptyJoystickState(1000);
  state.buttons.set(0, true);
  state.buttons.set(1, true);
  const cmd = commandFromState(state, mapping, 1000, 250);
  assertEquals(cmd.brake, 1);
  assertEquals(cmd.safeStopReason, "brake_button");
});
