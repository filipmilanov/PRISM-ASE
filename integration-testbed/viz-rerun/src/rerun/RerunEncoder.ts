import type { SceneEvent } from "../domain/sceneEvents";
import type { CarDatum } from "../zenoh/types";
import { Colors } from "./colors";
import { centerlineToLineStrip, groupConesByRerunEntity } from "./entityMapping";
import { EntityPath } from "./entityPaths";
import type { ConeAssetKind, SceneAssets, SceneAsset } from "./sceneAssets";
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
  private loadedConeAssets = new Set<ConeAssetKind>();

  constructor(
    private readonly wasm: RerunWasmEncoder,
    private readonly assets: SceneAssets,
    private readonly loadConeAsset: (kind: ConeAssetKind) => Promise<SceneAsset>,
  ) {}

  encodeStaticScene(): EncodedRerunChunk[] {
    if (this.staticSceneChunks !== null) {
      return this.staticSceneChunks;
    }

    const chunks = this.chunkFromBytes(this.wasm.drain_initial_rrd());
    chunks.push(...this.encodeCommandBatch([
      {
        type: "view_coordinates",
        entity_path: EntityPath.world,
      },
      {
        type: "asset3d",
        entity_path: EntityPath.carModel,
        blob_base64: toBase64(this.assets.car.bytes),
        media_type: this.assets.car.mediaType,
        static_: true,
      },
    ]));
    this.staticSceneChunks = chunks;
    return chunks;
  }

  async encodeEvent(event: SceneEvent): Promise<EncodedRerunChunk[]> {
    switch (event.type) {
      case "cones": {
        const groups = groupConesByRerunEntity(event.cones);
        const chunks: EncodedRerunChunk[] = [];
        for (const group of groups) {
          if (group.points.length === 0) {
            chunks.push(...this.encodeCommand({
              type: "instance_poses3d",
              entity_path: group.entityPath,
              translations: [],
              clear: true,
              static_: true,
            }));
            continue;
          }
          chunks.push(...await this.ensureConeAssetLoaded(group.entityPath));
          chunks.push(...this.encodeCommand({
            type: "instance_poses3d",
            entity_path: group.entityPath,
            translations: group.points,
            static_: false,
            timeline_ns: stampNsAsNumber(event.stampNs),
          }));
        }
        return chunks;
      }
      case "centerline": {
        const strip = centerlineToLineStrip(event.path);
        if (strip.length === 0) {
          return [];
        }
        return this.encodeCommand({
          type: "line_strips3d",
          entity_path: EntityPath.centerline,
          strips: [strip],
          colors: [Colors.centerline],
          radii: [0.025],
          timeline_ns: stampNsAsNumber(event.stampNs),
        });
      }
      case "car": {
        const timelineNs = stampNsAsNumber(event.car.stampNs);
        return this.encodeCarTelemetry(event.car, timelineNs).concat(this.encodeCarPose(event.car, timelineNs));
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

  private encodeCommandBatch(commands: WasmCommand[]): EncodedRerunChunk[] {
    return this.chunkFromBytes(this.wasm.encode_json_batch(JSON.stringify(commands)));
  }

  private encodeScalar(entityPath: string, value: number, timelineNs: number | undefined): EncodedRerunChunk[] {
    return this.encodeCommand({ type: "scalar", entity_path: entityPath, value, timeline_ns: timelineNs });
  }

  private async ensureConeAssetLoaded(entityPath: string): Promise<EncodedRerunChunk[]> {
    const kind = coneAssetKindForEntityPath(entityPath);
    if (kind === null || this.loadedConeAssets.has(kind)) {
      return [];
    }

    const asset = await this.loadConeAsset(kind);
    this.loadedConeAssets.add(kind);
    return this.encodeCommandBatch([
      {
        type: "asset3d",
        entity_path: entityPath,
        blob_base64: toBase64(asset.bytes),
        media_type: asset.mediaType,
        static_: true,
      },
    ]);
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
  const { loadSceneAssets, loadConeAsset } = await import("./sceneAssets");
  const assets = await loadSceneAssets();
  return new WasmBrowserRerunEncoder(new RerunWasmEncoder("prism-viz-rerun"), assets, loadConeAsset);
}

export function describeEventMapping(event: SceneEvent): unknown {
  switch (event.type) {
    case "cones":
      return groupConesByRerunEntity(event.cones);
    case "centerline":
      return centerlineToLineStrip(event.path);
    case "car":
      return {
        translation: [event.car.x, event.car.y, 0.0],
        yaw: event.car.yaw,
        telemetry: {
          speedMps: event.car.speedMps,
          yawRateRadS: event.car.yawRateRadS,
          steeringAngleRad: event.car.steeringAngleRad,
          positionX: event.car.x,
          positionY: event.car.y,
        },
      };
    case "status":
      return { message: event.message, state: event.state };
  }
}

function stampNsAsNumber(stampNs: bigint | null): number | undefined {
  return stampNs === null ? undefined : Number(stampNs);
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return globalThis.btoa(binary);
}

function coneAssetKindForEntityPath(entityPath: string): ConeAssetKind | null {
  switch (entityPath) {
    case EntityPath.conesYellow:
      return "yellow";
    case EntityPath.conesBlue:
      return "blue";
    case EntityPath.conesOrangeSmall:
      return "orangeSmall";
    case EntityPath.conesOrangeBig:
      return "orangeBig";
    default:
      return null;
  }
}
