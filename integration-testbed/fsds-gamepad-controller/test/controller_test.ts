import { assertEquals } from "jsr:@std/assert@1";

import { encodeJoystickEvent, JS_EVENT_AXIS, JS_EVENT_BUTTON } from "../src/gamepad-linux.ts";
import { runController } from "../src/controller.ts";
import { ControlPublisher } from "../src/publish.ts";
import { ControllerConfig, DriveCommand } from "../src/types.ts";

class CapturePublisher implements ControlPublisher {
  commands: DriveCommand[] = [];
  publish(command: DriveCommand): Promise<void> {
    this.commands.push(command);
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

Deno.test("runController publishes drive command then safe stop from fixture", async () => {
  const fixture = await Deno.makeTempFile();
  const events = [
    encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 0, value: 0, init: true }),
    encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 2, value: -32767, init: true }),
    encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 5, value: -32767, init: true }),
    encodeJoystickEvent({ type: JS_EVENT_BUTTON, number: 0, value: 1 }),
    encodeJoystickEvent({ type: JS_EVENT_AXIS, number: 5, value: 32767 }),
  ];
  const bytes = new Uint8Array(events.length * 8);
  events.forEach((event, index) => bytes.set(event, index * 8));
  await Deno.writeFile(fixture, bytes);

  const publisher = new CapturePublisher();
  const config: ControllerConfig = {
    device: "/dev/input/js0",
    zenohRouterUrl: "ws://127.0.0.1:10000",
    rosDomainId: 42,
    controlTopic: "/fsds/control_command",
    controlRateHz: 1000,
    dryRun: true,
    mockJoystickFile: fixture,
    maxIterations: 5,
    mapping: {
      steeringAxis: 0,
      throttleAxis: 5,
      brakeAxis: 2,
      deadmanButton: 0,
      brakeButton: 1,
      steeringDeadzone: 0.05,
      deadmanRequired: true,
    },
    staleTimeoutMs: 250,
    frameId: "manual_controller",
  };
  const code = await runController(config, publisher);
  assertEquals(code, 0);
  assertEquals(publisher.commands.some((cmd) => cmd.throttle === 1 && cmd.brake === 0), true);
  assertEquals(publisher.commands.at(-1)?.safeStopReason, "input_exhausted");
});
