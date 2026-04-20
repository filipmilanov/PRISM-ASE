export type ConnectionState = "connecting" | "live" | "error";

export type Point2D = {
  x: number;
  y: number;
};

export type ConeDatum = Point2D & {
  color: number;
};

export type CarDatum = Point2D & {
  speed: number;
  yaw: number;
  stampLabel: string;
};
