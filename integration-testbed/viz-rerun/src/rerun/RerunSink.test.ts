import { describe, expect, it, vi } from "vitest";

import type { SceneEvent } from "../domain/sceneEvents";
import { RerunSink } from "./RerunSink";
import type { BrowserRerunEncoder, EncodedRerunChunk } from "./RerunEncoder";

function readyEvent(): SceneEvent {
  return { type: "status", state: "live", message: "ready", receivedAtMs: 0 };
}

describe("RerunSink", () => {
  it("sends static chunks once and dispatches chunk kinds to the correct channel methods", async () => {
    const sendRrd = vi.fn();
    const sendTable = vi.fn();
    const close = vi.fn();
    const onStatus = vi.fn();
    const staticChunks: EncodedRerunChunk[] = [
      { kind: "rrd", bytes: new Uint8Array([1]) },
      { kind: "table", bytes: new Uint8Array([2]) },
    ];
    const encoder = {
      encodeStaticScene: vi.fn(() => staticChunks),
      encodeEvent: vi.fn(async () => [{ kind: "table", bytes: new Uint8Array([3]) }]),
    } as unknown as BrowserRerunEncoder;

    const sink = new RerunSink({ send_rrd: sendRrd, send_table: sendTable, close } as never, onStatus, encoder);

    await sink.handleEvent(readyEvent());
    await sink.handleEvent(readyEvent());

    expect((encoder.encodeStaticScene as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    expect((encoder.encodeEvent as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(2);
    expect(sendRrd).toHaveBeenCalledTimes(1);
    expect(sendTable).toHaveBeenCalledTimes(3);
    expect(onStatus).toHaveBeenNthCalledWith(1, { state: "ready", message: "Rerun channel ready" });
    expect(onStatus).toHaveBeenNthCalledWith(2, { state: "ready", message: "Rerun channel ready" });

    expect(sendRrd).toHaveBeenCalledWith(staticChunks[0].bytes);
    expect(sendTable).toHaveBeenNthCalledWith(1, staticChunks[1].bytes);
    expect(sendTable).toHaveBeenNthCalledWith(2, new Uint8Array([3]));
    expect(sendTable).toHaveBeenNthCalledWith(3, new Uint8Array([3]));
    expect(close).not.toHaveBeenCalled();
  });

  it("disables itself after an encoder failure", async () => {
    const sendRrd = vi.fn();
    const sendTable = vi.fn();
    const close = vi.fn();
    const onStatus = vi.fn();
    const encoder = {
      encodeStaticScene: vi.fn(() => [{ kind: "table", bytes: new Uint8Array([1]) }]),
      encodeEvent: vi.fn(async () => {
        throw new Error("boom");
      }),
    } as unknown as BrowserRerunEncoder;

    const sink = new RerunSink({ send_rrd: sendRrd, send_table: sendTable, close } as never, onStatus, encoder);

    await sink.handleEvent(readyEvent());
    await sink.handleEvent(readyEvent());

    expect((encoder.encodeStaticScene as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    expect((encoder.encodeEvent as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    expect(sendRrd).not.toHaveBeenCalled();
    expect(sendTable).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith({ state: "error", message: "boom" });
  });
});
