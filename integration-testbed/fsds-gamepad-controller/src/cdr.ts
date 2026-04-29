import { getReader, getWriter } from "./schemas.ts";
import { ControlCommand } from "./types.ts";

export const CONTROL_COMMAND_SCHEMA = "fs_msgs/ControlCommand";

export function nowHeader(frameId = "manual_controller"): ControlCommand["header"] {
  const ms = Date.now();
  const sec = Math.floor(ms / 1000);
  return {
    stamp: {
      sec,
      nanosec: (ms - sec * 1000) * 1_000_000,
    },
    frame_id: frameId,
  };
}

export function toControlCommand(
  command: { throttle: number; steering: number; brake: number },
  frameId = "manual_controller",
): ControlCommand {
  return {
    header: nowHeader(frameId),
    throttle: command.throttle,
    steering: command.steering,
    brake: command.brake,
  };
}

export function encodeControlCommand(command: ControlCommand): Uint8Array {
  return getWriter(CONTROL_COMMAND_SCHEMA).writeMessage(command);
}

export function decodeControlCommand(bytes: Uint8Array): ControlCommand {
  return getReader(CONTROL_COMMAND_SCHEMA).readMessage(bytes) as ControlCommand;
}
