import { DriveCommand, GamepadMapping } from "./types.ts";
import { JoystickState } from "./gamepad-linux.ts";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeAxis(raw: number | undefined): number {
  return clamp((raw ?? 0) / 32767, -1, 1);
}

export function normalizeTrigger(raw: number | undefined): number {
  return clamp(((raw ?? -32767) + 32767) / 65534, 0, 1);
}

export function applyDeadzone(value: number, deadzone: number): number {
  return Math.abs(value) < deadzone ? 0 : value;
}

export function safeStop(reason: string, deadman = false): DriveCommand {
  return {
    throttle: 0,
    steering: 0,
    brake: 1,
    deadman,
    safeStopReason: reason,
  };
}

export function commandFromState(
  state: JoystickState,
  mapping: GamepadMapping,
  now = Date.now(),
  staleTimeoutMs = 250,
): DriveCommand {
  const age = now - state.lastEventAt;
  const deadman = state.buttons.get(mapping.deadmanButton) === true;
  if (age > staleTimeoutMs) return safeStop("stale_input", deadman);
  if (state.buttons.get(mapping.brakeButton) === true) return safeStop("brake_button", deadman);
  if (mapping.deadmanRequired && !deadman) return safeStop("deadman_released", deadman);

  const steering = applyDeadzone(
    normalizeAxis(state.axes.get(mapping.steeringAxis)),
    mapping.steeringDeadzone,
  );
  const throttle = normalizeTrigger(state.axes.get(mapping.throttleAxis));
  const brake = normalizeTrigger(state.axes.get(mapping.brakeAxis));
  return {
    throttle: clamp(throttle, 0, 1),
    steering: clamp(steering, -1, 1),
    brake: clamp(brake, 0, 1),
    deadman,
    safeStopReason: null,
  };
}
