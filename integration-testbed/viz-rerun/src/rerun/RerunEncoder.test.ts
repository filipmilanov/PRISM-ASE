import { describe, expect, it } from "vitest";

import { ConeColor } from "../zenoh/types";
import { WasmBrowserRerunEncoder, describeEventMapping } from "./RerunEncoder";
import type { RerunWasmEncoder } from "./wasm/prism_rerun_wasm_encoder";

describe("RerunEncoder", () => {
  it("wraps complete encoded WASM RRD files as chunks", () => {
    const fakeWasm = {
      drain_initial_rrd: () => new Uint8Array([]),
      encode_json: () => new Uint8Array([82, 82, 70, 50, 1, 2]),
      encode_json_batch: () => new Uint8Array([82, 82, 70, 50, 3, 4]),
    } as unknown as RerunWasmEncoder;
    const fakeAssets = {
      car: { bytes: new Uint8Array([1]), mediaType: "model/gltf-binary" as const },
    };
    const encoder = new WasmBrowserRerunEncoder(fakeWasm, fakeAssets, async () => {
      throw new Error("unexpected cone asset load");
    });

    expect(encoder.encodeStaticScene()[0]).toEqual({
      kind: "rrd",
      bytes: new Uint8Array([82, 82, 70, 50, 3, 4]),
    });
  });

  it("keeps static assets and dynamic poses in the same FLU frame", async () => {
    const batchCalls: string[] = [];
    const commandCalls: string[] = [];
    const fakeWasm = {
      drain_initial_rrd: () => new Uint8Array([]),
      encode_json: (json: string) => {
        commandCalls.push(json);
        return new Uint8Array([82, 82, 70, 50, 1, 2]);
      },
      encode_json_batch: (json: string) => {
        batchCalls.push(json);
        return new Uint8Array([82, 82, 70, 50, 3, 4]);
      },
    } as unknown as RerunWasmEncoder;
    const fakeAssets = {
      car: { bytes: new Uint8Array([1]), mediaType: "model/gltf-binary" as const },
    };
    const loadedConeKinds: string[] = [];
    const encoder = new WasmBrowserRerunEncoder(fakeWasm, fakeAssets, async (kind) => {
      loadedConeKinds.push(kind);
      return {
        bytes: new Uint8Array([2]),
        mediaType: "model/gltf-binary" as const,
      };
    });

    encoder.encodeStaticScene();
    expect(batchCalls).toHaveLength(1);

    const staticCommands = JSON.parse(batchCalls[0]) as Array<{
      type: string;
      entity_path: string;
      translation?: number[];
      rotation_axis?: string;
      yaw_rad?: number;
      quaternions?: number[][];
    }>;
    const carAsset = staticCommands.find(
      (command) => command.type === "asset3d" && command.entity_path === "/world/car/model",
    );
    expect(carAsset).toBeDefined();
    expect(
      staticCommands.some(
        (command) => command.type === "instance_poses3d" && command.entity_path === "/world/car/model",
      ),
    ).toBe(false);
    expect(
      staticCommands.some(
        (command) => command.type === "asset3d" && command.entity_path !== "/world/car/model",
      ),
    ).toBe(false);

    await encoder.encodeEvent({
      type: "cones",
      cones: [{ x: 1, y: 2, color: ConeColor.ORANGE_SMALL }],
      stampNs: 123n,
    });
    expect(loadedConeKinds).toEqual(["orangeSmall"]);
    expect(batchCalls).toHaveLength(2);
    const coneAssetBatch = JSON.parse(batchCalls[1]) as Array<{ type: string; entity_path: string }>;
    expect(coneAssetBatch).toMatchObject([
      {
        type: "asset3d",
        entity_path: "/world/track/cones/orange_small",
      },
    ]);
    const coneCommandJson = commandCalls.find((json) => JSON.parse(json).entity_path === "/world/track/cones/orange_small");
    expect(coneCommandJson).toBeDefined();
    const coneCommand = JSON.parse(coneCommandJson as string) as { type: string; entity_path: string; quaternions?: number[][] };
    expect(coneCommand).toMatchObject({
      type: "instance_poses3d",
      entity_path: "/world/track/cones/orange_small",
    });
    expect(coneCommand.quaternions).toBeUndefined();
  });

  it("keeps deterministic mappings available for the browser encoder", () => {
    expect(describeEventMapping({
      type: "car",
      car: {
        x: 1,
        y: 2,
        yaw: 3,
        speedMps: 4,
        yawRateRadS: 5,
        steeringAngleRad: 6,
        stampLabel: "1.000000000",
        stampNs: 1_000_000_000n,
      },
    })).toMatchObject({
      translation: [1, 2, 0.0],
      yaw: 3,
    });
  });
});
