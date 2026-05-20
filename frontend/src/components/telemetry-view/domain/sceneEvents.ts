import type { CarDatum, ConeDatum, ConnectionState, Point2D } from "../../../zenoh/types";

export type SceneEvent =
  | { type: "status"; state: ConnectionState; message: string; receivedAtMs: number }
  | { type: "cones"; cones: ConeDatum[]; stampNs: bigint | null }
  | { type: "centerline"; path: Point2D[]; stampNs: bigint | null }
  | { type: "car"; car: CarDatum };

export interface VisualizationSink {
  handleEvent(event: SceneEvent): void | Promise<void>;
  dispose?(): void | Promise<void>;
}
