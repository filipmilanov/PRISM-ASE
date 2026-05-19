import { ControllerConfig, GamepadMapping } from "./types.ts";

export class ConfigError extends Error {
  readonly exitCode = 2;
}

function env(name: string): string | undefined {
  const v = Deno.env.get(name);
  return v && v.length > 0 ? v : undefined;
}

function parseNumber(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ConfigError(`${name} must be numeric, got ${value}`);
  return n;
}

function parseInteger(name: string, value: string | undefined, fallback: number): number {
  const n = parseNumber(name, value, fallback);
  if (!Number.isInteger(n)) throw new ConfigError(`${name} must be an integer, got ${value}`);
  return n;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (/^(1|true|yes)$/i.test(value)) return true;
  if (/^(0|false|no)$/i.test(value)) return false;
  throw new ConfigError(`expected boolean, got ${value}`);
}

function mappingWithOverrides(mapping: GamepadMapping): GamepadMapping {
  return {
    ...mapping,
    deadmanButton: parseInteger("DEADMAN_BUTTON", env("DEADMAN_BUTTON"), mapping.deadmanButton),
    brakeButton: parseInteger("BRAKE_BUTTON", env("BRAKE_BUTTON"), mapping.brakeButton),
    steeringAxis: parseInteger("STEERING_AXIS", env("STEERING_AXIS"), mapping.steeringAxis),
    throttleAxis: parseInteger("THROTTLE_AXIS", env("THROTTLE_AXIS"), mapping.throttleAxis),
    brakeAxis: parseInteger("BRAKE_AXIS", env("BRAKE_AXIS"), mapping.brakeAxis),
    steeringDeadzone: parseNumber(
      "STEERING_DEADZONE",
      env("STEERING_DEADZONE"),
      mapping.steeringDeadzone,
    ),
    deadmanRequired: parseBool(env("DEADMAN_REQUIRED"), mapping.deadmanRequired),
  };
}

export async function loadMapping(path = "config/mapping.f710.json"): Promise<GamepadMapping> {
  const parsed = JSON.parse(await Deno.readTextFile(path)) as GamepadMapping;
  for (
    const key of [
      "steeringAxis",
      "throttleAxis",
      "brakeAxis",
      "deadmanButton",
      "brakeButton",
    ] as const
  ) {
    if (!Number.isInteger(parsed[key]) || parsed[key] < 0) {
      throw new ConfigError(`mapping ${key} must be a non-negative integer`);
    }
  }
  if (!Number.isFinite(parsed.steeringDeadzone) || parsed.steeringDeadzone < 0) {
    throw new ConfigError("mapping steeringDeadzone must be non-negative");
  }
  if (typeof parsed.deadmanRequired !== "boolean") {
    throw new ConfigError("mapping deadmanRequired must be boolean");
  }
  return parsed;
}

export type CliOptions = {
  device?: string;
  zenohRouterUrl?: string;
  rosDomainId?: string;
  controlTopic?: string;
  controlRateHz?: string;
  mapping?: string;
  dryRun?: boolean;
  mockJoystickFile?: string;
  maxIterations?: string;
  staleTimeoutMs?: string;
  frameId?: string;
};

export async function buildConfig(opts: CliOptions): Promise<ControllerConfig> {
  const device = opts.device ?? env("JOYSTICK_DEVICE") ?? "/dev/input/js0";
  const mapping = mappingWithOverrides(
    await loadMapping(opts.mapping ?? env("GAMEPAD_MAPPING") ?? "config/mapping.f710.json"),
  );
  return {
    device,
    zenohRouterUrl: opts.zenohRouterUrl ?? env("ZENOH_ROUTER_URL") ?? "ws://127.0.0.1:10000",
    rosDomainId: parseInteger("ROS_DOMAIN_ID", opts.rosDomainId ?? env("ROS_DOMAIN_ID"), 42),
    controlTopic: opts.controlTopic ?? env("CONTROL_TOPIC") ?? "/fsds/control_command",
    controlRateHz: parseNumber("CONTROL_RATE_HZ", opts.controlRateHz ?? env("CONTROL_RATE_HZ"), 50),
    dryRun: opts.dryRun === true || parseBool(env("DRY_RUN"), false),
    mockJoystickFile: opts.mockJoystickFile ?? env("MOCK_JOYSTICK_FILE"),
    maxIterations: opts.maxIterations
      ? parseInteger("maxIterations", opts.maxIterations, 0)
      : undefined,
    mapping,
    staleTimeoutMs: parseInteger(
      "STALE_TIMEOUT_MS",
      opts.staleTimeoutMs ?? env("STALE_TIMEOUT_MS"),
      250,
    ),
    frameId: opts.frameId ?? env("CONTROL_FRAME_ID") ?? "manual_controller",
  };
}
