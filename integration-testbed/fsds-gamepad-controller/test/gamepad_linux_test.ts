import { assertEquals } from "jsr:@std/assert@1";

import {
  applyJoystickEvent,
  emptyJoystickState,
  encodeJoystickEvent,
  JS_EVENT_AXIS,
  JS_EVENT_BUTTON,
  parseJoystickEvent,
} from "../src/gamepad-linux.ts";

Deno.test("parseJoystickEvent decodes Linux js_event fields", () => {
  const event = parseJoystickEvent(
    encodeJoystickEvent({ time: 123, value: -456, type: JS_EVENT_AXIS, number: 2, init: true }),
  );
  assertEquals(event.time, 123);
  assertEquals(event.value, -456);
  assertEquals(event.kind, "axis");
  assertEquals(event.number, 2);
  assertEquals(event.init, true);
});

Deno.test("applyJoystickEvent tracks axis and button state", () => {
  const state = emptyJoystickState(1000);
  applyJoystickEvent(
    state,
    parseJoystickEvent(encodeJoystickEvent({ value: 111, type: JS_EVENT_AXIS, number: 0 })),
    1100,
  );
  applyJoystickEvent(
    state,
    parseJoystickEvent(encodeJoystickEvent({ value: 1, type: JS_EVENT_BUTTON, number: 0 })),
    1200,
  );
  assertEquals(state.axes.get(0), 111);
  assertEquals(state.buttons.get(0), true);
  assertEquals(state.lastEventAt, 1200);
  assertEquals(state.eventCount, 2);
});
