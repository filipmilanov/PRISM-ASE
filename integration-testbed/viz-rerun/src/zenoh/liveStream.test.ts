import { describe, expect, it, vi } from "vitest";

import { LiveStream, topicKeyForKeyExpr, wildcardForTopics } from "./liveStream";
import type { ProtocolContract } from "./protocol";
import { getReader } from "./cdr";
import { openSession } from "./zenohClient";

vi.mock("./cdr", () => ({
  getReader: vi.fn(),
}));

vi.mock("./zenohClient", () => ({
  openSession: vi.fn(),
}));

describe("liveStream helpers", () => {
  it("maps key expressions to the configured topic key", () => {
    const topics: ProtocolContract["zenoh"]["topics"] = {
      cones: "/foo/cones",
      carstate: "/foo/carstate",
      global_path: "/foo/global_path",
    };

    expect(topicKeyForKeyExpr(topics, "/foo/cones")).toBe("cones");
    expect(topicKeyForKeyExpr(topics, "/foo/cones/front")).toBe("cones");
    expect(topicKeyForKeyExpr(topics, "/foo/carstate")).toBe("carstate");
    expect(topicKeyForKeyExpr(topics, "/foo/unknown")).toBeNull();
  });

  it("derives a wildcard key expression from the common topic prefix", () => {
    const topics: ProtocolContract["zenoh"]["topics"] = {
      cones: "/foo/bar/baz/cones",
      carstate: "/foo/bar/baz/carstate",
      global_path: "/foo/bar/baz/global_path",
    };

    expect(wildcardForTopics(topics)).toBe("/foo/bar/**");
  });
});

describe("LiveStream", () => {
  it("routes samples through the matching readers and emits live status once", async () => {
    const declareSubscriber = vi.fn();
    const close = vi.fn();
    const undeclare = vi.fn();
    const onEvent = vi.fn();
    const onStatus = vi.fn();

    const sampleHandlers: Array<(sample: unknown) => void> = [];
    const session = {
      declareSubscriber: declareSubscriber.mockImplementation(async (_keyExpr: string, options: { handler: (sample: unknown) => void }) => {
        sampleHandlers.push(options.handler);
        return { undeclare };
      }),
      close,
    };

    (openSession as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(session);

    const readerMap = new Map<string, { readMessage: (buffer: ArrayBufferView | ArrayBuffer) => unknown }>();
    readerMap.set("prism_msgs/ConeArray", {
      readMessage: () => ({
        cones: [
          { pose: { position: { x: 1, y: 2 } }, color: 1, confidence: 0.75 },
        ],
      }),
    });
    readerMap.set("nav_msgs/Path", {
      readMessage: () => ({
        poses: [{ pose: { position: { x: 3, y: 4 } } }],
      }),
    });
    readerMap.set("prism_msgs/CarState", {
      readMessage: () => ({
        header: { stamp: { sec: 5, nanosec: 6 } },
        pose: { position: { x: 7, y: 8 }, orientation: { z: 0, w: 1 } },
        velocity: { linear: { x: 9 }, angular: { z: 10 } },
        current_steering_angle: 0.5,
      }),
    });

    (getReader as unknown as ReturnType<typeof vi.fn>).mockImplementation((typeName: string) => {
      const reader = readerMap.get(typeName);
      if (!reader) {
        throw new Error(`unexpected reader ${typeName}`);
      }
      return reader;
    });

    const stream = new LiveStream(
      "ws://router",
      {
        zenoh: {
          topics: {
            cones: "/foo/bar/baz/cones",
            carstate: "/foo/bar/baz/carstate",
            global_path: "/foo/bar/baz/global_path",
          },
          services: {},
          reply_keyexpr_rule: "",
          request_framing: { payload: "", attachment: "" },
          reply_framing: { payload: "", attachment: "" },
        },
        auth_token_field: "",
        interfaces: { topics: {}, services: {} },
        services: { get_parameters: "", set_parameters: "", describe_parameters: "" },
        cone_enums: { color: {}, source: {} },
        topics: { cones: "", carstate: "", global_path: "" },
      },
      { onEvent, onStatus },
      25,
    );

    await stream.start();
    expect(declareSubscriber).toHaveBeenCalledWith("/foo/bar/**", expect.objectContaining({ handler: expect.any(Function) }));
    expect(onStatus).toHaveBeenCalledWith("connecting", "Connecting to ws://router");
    expect(onStatus).toHaveBeenCalledWith("connecting", "Connected. Waiting for topic data...");

    expect(sampleHandlers).toHaveLength(1);
    sampleHandlers[0]?.({
      keyexpr: () => ({ toString: () => "/foo/bar/baz/cones" }),
      payload: () => ({ toBytes: () => new Uint8Array([1, 2, 3]) }),
    });
    sampleHandlers[0]?.({
      keyexpr: () => ({ toString: () => "/foo/bar/baz/global_path" }),
      payload: () => ({ toBytes: () => new Uint8Array([4, 5, 6]) }),
    });
    sampleHandlers[0]?.({
      keyexpr: () => ({ toString: () => "/foo/bar/baz/carstate" }),
      payload: () => ({ toBytes: () => new Uint8Array([7, 8, 9]) }),
    });

    expect(onStatus).toHaveBeenCalledWith("live", "Streaming live samples from ws://router");
    expect(onEvent).toHaveBeenCalledWith({
      type: "cones",
      cones: [{ x: 1, y: 2, color: 1, confidence: 0.75 }],
      stampNs: null,
    });
    expect(onEvent).toHaveBeenCalledWith({
      type: "centerline",
      path: [{ x: 3, y: 4 }],
      stampNs: null,
    });
    expect(onEvent).toHaveBeenCalledWith({
      type: "car",
      car: expect.objectContaining({
        x: 7,
        y: 8,
        yaw: 0,
        speedMps: 9,
        yawRateRadS: 10,
        steeringAngleRad: 0.5,
        stampLabel: "5.000000006",
        stampNs: 5_000_000_006n,
      }),
    });

    await stream.stop();
    expect(undeclare).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
