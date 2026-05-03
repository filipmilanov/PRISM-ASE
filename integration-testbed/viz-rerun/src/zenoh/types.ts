export type ConnectionState = "connecting" | "live" | "error";

export type Point2D = {
  x: number;
  y: number;
};

export type ConeDatum = Point2D & {
  color: number;
  confidence?: number;
};

export type CarDatum = Point2D & {
  yaw: number;
  speedMps: number;
  yawRateRadS: number;
  steeringAngleRad: number;
  stampLabel: string;
  stampNs: bigint | null;
};

export const ConeColor = {
  UNKNOWN: 0,
  YELLOW: 1,
  BLUE: 2,
  ORANGE_SMALL: 3,
  ORANGE_BIG: 4,
} as const;
