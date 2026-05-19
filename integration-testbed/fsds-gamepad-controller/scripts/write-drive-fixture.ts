import {
  encodeJoystickEvent,
  JS_EVENT_AXIS,
  JS_EVENT_BUTTON,
} from "../src/gamepad-linux.ts";

const output = Deno.args[0] ?? "test/fixtures/f710_drive.bin";
const chunks = [
  encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 0, value: 0, init: true }),
  encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 2, value: -32767, init: true }),
  encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 5, value: -32767, init: true }),
  encodeJoystickEvent({ type: JS_EVENT_BUTTON, number: 0, value: 1 }),
  encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 5, value: 12000 }),
  encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 0, value: -8000 }),
  encodeJoystickEvent({ type: JS_EVENT_BUTTON, number: 1, value: 1 }),
  encodeJoystickEvent({ type: JS_EVENT_BUTTON, number: 0, value: 0 }),
];
const out = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.byteLength, 0));
let offset = 0;
for (const chunk of chunks) {
  out.set(chunk, offset);
  offset += chunk.byteLength;
}
await Deno.writeFile(output, out);
console.error(`wrote ${output}`);
