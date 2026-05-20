import type { SceneEvent } from "../domain/sceneEvents";
import type { CarDatum } from "../../../zenoh/types";
import { EntityPath } from "./entityPaths";
import initWasm, { RerunWasmEncoder } from "./wasm/prism_rerun_wasm_encoder";

export type EncodedRerunChunk = {
  kind: "rrd" | "table";
  bytes: Uint8Array;
};

export interface BrowserRerunEncoder {
  encodeStaticScene(): EncodedRerunChunk[];
  encodeEvent(event: SceneEvent): Promise<EncodedRerunChunk[]>;
  encodeCarTelemetry(car: CarDatum, timelineNs?: number): EncodedRerunChunk[];
  encodeCarPose(car: CarPose, timelineNs?: number): EncodedRerunChunk[];
}

type CarPose = {
  x: number;
  y: number;
  yaw: number;
};

type WasmCommand =
  | {
      type: "points3d";
      entity_path: string;
      positions: Array<[number, number, number]>;
      colors?: Array<[number, number, number, number]>;
      radii?: number[];
      static_?: boolean;
      timeline_ns?: number;
    }
  | {
      type: "line_strips3d";
      entity_path: string;
      strips: Array<Array<[number, number, number]>>;
      colors?: Array<[number, number, number, number]>;
      radii?: number[];
      static_?: boolean;
      timeline_ns?: number;
    }
  | {
      type: "boxes3d";
      entity_path: string;
      centers: Array<[number, number, number]>;
      sizes: Array<[number, number, number]>;
      colors?: Array<[number, number, number, number]>;
      static_?: boolean;
      timeline_ns?: number;
    }
  | {
      type: "asset3d";
      entity_path: string;
      blob_base64: string;
      media_type?: string;
      static_?: boolean;
    }
  | {
      type: "instance_poses3d";
      entity_path: string;
      translations: Array<[number, number, number]>;
      quaternions?: Array<[number, number, number, number]>;
      scales?: Array<[number, number, number]>;
      clear?: boolean;
      static_?: boolean;
      timeline_ns?: number;
    }
  | {
      type: "transform3d";
      entity_path: string;
      translation: [number, number, number];
      yaw_rad: number;
      rotation_axis?: "x" | "y" | "z";
      scale?: [number, number, number];
      static_?: boolean;
      timeline_ns?: number;
    }
  | {
      type: "pinhole";
      entity_path: string;
      fov_y_rad: number;
      aspect_ratio: number;
      camera_xyz?: "FLU" | "RDF";
      static_?: boolean;
    }
  | {
      type: "view_coordinates";
      entity_path: string;
    }
  | { type: "scalar"; entity_path: string; value: number; timeline_ns?: number }
  | { type: "text_log"; entity_path: string; text: string; timeline_ns?: number };

export class WasmBrowserRerunEncoder implements BrowserRerunEncoder {
  private staticSceneChunks: EncodedRerunChunk[] | null = null;

  constructor(private readonly wasm: RerunWasmEncoder) {}

  encodeStaticScene(): EncodedRerunChunk[] {
    if (this.staticSceneChunks !== null) {
      return this.staticSceneChunks;
    }

    const chunks = this.chunkFromBytes(this.wasm.drain_initial_rrd());
    this.staticSceneChunks = chunks;
    return chunks;
  }

  async encodeEvent(event: SceneEvent): Promise<EncodedRerunChunk[]> {
    switch (event.type) {
      case "cones":
        return [];
      case "centerline":
        return [];
      case "car": {
        const timelineNs = stampNsAsNumber(event.car.stampNs);
        return this.encodeCarTelemetry(event.car, timelineNs);
      }
      case "status":
        return [];
    }
  }

  encodeCarTelemetry(car: CarDatum, timelineNs?: number): EncodedRerunChunk[] {
    return [
      ...this.encodeScalar(EntityPath.speed, car.speedMps, timelineNs),
      ...this.encodeScalar(EntityPath.yaw, car.yaw, timelineNs),
      ...this.encodeScalar(EntityPath.yawRate, car.yawRateRadS, timelineNs),
      ...this.encodeScalar(EntityPath.steeringAngle, car.steeringAngleRad, timelineNs),
      ...this.encodeScalar(EntityPath.positionX, car.x, timelineNs),
      ...this.encodeScalar(EntityPath.positionY, car.y, timelineNs),
    ];
  }

  encodeCarPose(car: CarPose, timelineNs?: number): EncodedRerunChunk[] {
    return this.encodeCommand({
      type: "transform3d",
      entity_path: EntityPath.car,
      translation: [car.x, car.y, 0.0],
      yaw_rad: car.yaw,
      rotation_axis: "z",
      timeline_ns: timelineNs,
    });
  }

  private encodeScalar(entityPath: string, value: number, timelineNs: number | undefined): EncodedRerunChunk[] {
    return this.encodeCommand({ type: "scalar", entity_path: entityPath, value, timeline_ns: timelineNs });
  }

  private encodeCommand(command: WasmCommand): EncodedRerunChunk[] {
    return this.chunkFromBytes(this.wasm.encode_json(JSON.stringify(command)));
  }

  private chunkFromBytes(bytes: Uint8Array): EncodedRerunChunk[] {
    return bytes.length > 0 ? [{ kind: "rrd", bytes }] : [];
  }
}

let wasmInitPromise: Promise<unknown> | null = null;

export async function createBrowserRerunEncoder(): Promise<BrowserRerunEncoder> {
  wasmInitPromise ??= initWasm();
  await wasmInitPromise;
  return new WasmBrowserRerunEncoder(new RerunWasmEncoder("prism-viz-rerun"));
}

function stampNsAsNumber(stampNs: bigint | null): number | undefined {
  return stampNs === null ? undefined : Number(stampNs);
}
