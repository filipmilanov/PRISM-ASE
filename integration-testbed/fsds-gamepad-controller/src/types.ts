export type ControlCommand = {
  header: {
    stamp: {
      sec: number;
      nanosec: number;
    };
    frame_id: string;
  };
  throttle: number;
  steering: number;
  brake: number;
};

export type DriveCommand = {
  throttle: number;
  steering: number;
  brake: number;
  deadman: boolean;
  safeStopReason: string | null;
};

export type GamepadMapping = {
  name?: string;
  steeringAxis: number;
  throttleAxis: number;
  brakeAxis: number;
  deadmanButton: number;
  brakeButton: number;
  steeringDeadzone: number;
  deadmanRequired: boolean;
};

export type ControllerConfig = {
  device: string;
  zenohRouterUrl: string;
  rosDomainId: number;
  controlTopic: string;
  controlRateHz: number;
  dryRun: boolean;
  mockJoystickFile?: string;
  maxIterations?: number;
  mapping: GamepadMapping;
  staleTimeoutMs: number;
  frameId: string;
  abortSignal?: AbortSignal;
};
