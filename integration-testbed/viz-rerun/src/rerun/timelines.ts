export const ROS_TIME_TIMELINE = "ros_time";

export function timelineTimestampNs(stampNs: bigint | null, fallbackMs = performance.now()): bigint {
  return stampNs ?? BigInt(Math.trunc(fallbackMs * 1_000_000));
}
