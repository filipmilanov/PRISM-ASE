import type { CarDatum, ConeDatum, Point2D } from "./types";

type QuaternionLike = {
  x?: number;
  y?: number;
  z?: number;
  w?: number;
};

type StampLike = {
  sec?: number;
  nanosec?: number;
  nsec?: number;
};

type MessageRecord = Record<string, unknown>;

export function yawFromQuaternion(quaternion: QuaternionLike): number {
  const x = quaternion.x ?? 0;
  const y = quaternion.y ?? 0;
  const z = quaternion.z ?? 0;
  const w = quaternion.w ?? 1;
  const siny = 2 * (w * z + x * y);
  const cosy = 1 - 2 * (y * y + z * z);
  return Math.atan2(siny, cosy);
}

export function normalizeCones(message: MessageRecord): ConeDatum[] {
  const cones = Array.isArray(message.cones) ? message.cones : [];
  return cones.flatMap((cone) => {
    if (!cone || typeof cone !== "object") {
      return [];
    }
    const coneRecord = cone as MessageRecord;
    const pose = asOptionalRecord(coneRecord.pose);
    const position = asOptionalRecord(pose?.position);
    if (!position) {
      return [];
    }
    const normalized: ConeDatum = {
      x: numberField(position, "x"),
      y: numberField(position, "y"),
      color: numberField(coneRecord, "color"),
    };
    const confidence = optionalNumberField(coneRecord, "confidence");
    if (confidence !== undefined) {
      normalized.confidence = confidence;
    }
    return [normalized];
  });
}

export function normalizeGlobalPath(message: MessageRecord): Point2D[] {
  const poses = Array.isArray(message.poses) ? message.poses : [];
  return poses.flatMap((entry) => {
    const pose = asOptionalRecord(asOptionalRecord(entry)?.pose);
    const position = asOptionalRecord(pose?.position);
    if (!position) {
      return [];
    }
    return [{
      x: numberField(position, "x"),
      y: numberField(position, "y"),
    }];
  });
}

export function normalizeCarState(message: MessageRecord): CarDatum {
  const pose = asRecord(message.pose, "carstate.pose");
  const position = asRecord(pose.position, "carstate.pose.position");
  const orientation = asRecord(pose.orientation, "carstate.pose.orientation");
  const velocity = asRecord(message.velocity, "carstate.velocity");
  const linear = asRecord(velocity.linear, "carstate.velocity.linear");
  const angular = asOptionalRecord(velocity.angular);
  const stamp = asOptionalRecord(asOptionalRecord(message.header)?.stamp);

  return {
    x: numberField(position, "x"),
    y: numberField(position, "y"),
    yaw: yawFromQuaternion(orientation),
    speedMps: numberField(linear, "x"),
    yawRateRadS: angular ? numberField(angular, "z") : 0,
    steeringAngleRad: optionalNumberField(message, "current_steering_angle") ?? 0,
    stampLabel: stamp ? formatRosStamp(stamp) : "n/a",
    stampNs: stamp ? rosStampToNanoseconds(stamp) : null,
  };
}

export function formatRosStamp(stamp: StampLike): string {
  const sec = stamp.sec ?? 0;
  const nanosec = stamp.nanosec ?? stamp.nsec ?? 0;
  return `${sec}.${String(nanosec).padStart(9, "0")}`;
}

export function rosStampToNanoseconds(stamp: StampLike): bigint | null {
  const sec = stamp.sec ?? 0;
  const nanosec = stamp.nanosec ?? stamp.nsec ?? 0;
  if (!Number.isFinite(sec) || !Number.isFinite(nanosec) || sec < 0 || nanosec < 0) {
    return null;
  }
  return BigInt(Math.trunc(sec)) * 1_000_000_000n + BigInt(Math.trunc(nanosec));
}

function asRecord(value: unknown, path: string): MessageRecord {
  if (!value || typeof value !== "object") {
    throw new Error(`expected object at ${path}`);
  }
  return value as MessageRecord;
}

function asOptionalRecord(value: unknown): MessageRecord | null {
  return value && typeof value === "object" ? value as MessageRecord : null;
}

function numberField(record: MessageRecord, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`expected finite number at '${key}'`);
  }
  return value;
}

function optionalNumberField(record: MessageRecord, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
