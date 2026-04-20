import type { CarDatum, ConeDatum, Point2D } from "./types.ts";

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
    const pose = coneRecord.pose;
    if (!pose || typeof pose !== "object") {
      return [];
    }
    const poseRecord = pose as MessageRecord;
    const position = poseRecord.position;
    if (!position || typeof position !== "object") {
      return [];
    }
    const positionRecord = position as MessageRecord;
    return [{
      x: numberField(positionRecord, "x"),
      y: numberField(positionRecord, "y"),
      color: numberField(coneRecord, "color"),
    }];
  });
}

export function normalizeGlobalPath(message: MessageRecord): Point2D[] {
  const poses = Array.isArray(message.poses) ? message.poses : [];
  return poses.flatMap((entry) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }
    const entryRecord = entry as MessageRecord;
    const pose = entryRecord.pose;
    if (!pose || typeof pose !== "object") {
      return [];
    }
    const poseRecord = pose as MessageRecord;
    const position = poseRecord.position;
    if (!position || typeof position !== "object") {
      return [];
    }
    const positionRecord = position as MessageRecord;
    return [{
      x: numberField(positionRecord, "x"),
      y: numberField(positionRecord, "y"),
    }];
  });
}

export function normalizeCarState(message: MessageRecord): CarDatum {
  const pose = asRecord(message.pose, "carstate.pose");
  const position = asRecord(pose.position, "carstate.pose.position");
  const orientation = asRecord(pose.orientation, "carstate.pose.orientation");
  const velocity = asRecord(message.velocity, "carstate.velocity");
  const linear = asRecord(velocity.linear, "carstate.velocity.linear");
  const stamp = asRecord(asRecord(message.header, "carstate.header").stamp, "carstate.header.stamp");

  return {
    x: numberField(position, "x"),
    y: numberField(position, "y"),
    yaw: yawFromQuaternion(orientation),
    speed: numberField(linear, "x"),
    stampLabel: formatRosStamp(stamp),
  };
}

export function formatRosStamp(stamp: StampLike): string {
  const sec = stamp.sec ?? 0;
  const nanosec = stamp.nanosec ?? stamp.nsec ?? 0;
  return `${sec}.${String(nanosec).padStart(9, "0")}`;
}

function asRecord(value: unknown, path: string): MessageRecord {
  if (!value || typeof value !== "object") {
    throw new Error(`expected object at ${path}`);
  }
  return value as MessageRecord;
}

function numberField(record: MessageRecord, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`expected finite number at '${key}'`);
  }
  return value;
}
