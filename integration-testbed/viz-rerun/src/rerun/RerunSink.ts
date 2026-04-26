import type { LogChannel } from "@rerun-io/web-viewer";

import type { SceneEvent, VisualizationSink } from "../domain/sceneEvents";
import type { BrowserRerunEncoder, EncodedRerunChunk } from "./RerunEncoder";

export type RerunSinkStatus =
  | { state: "ready"; message: string }
  | { state: "error"; message: string };

export class RerunSink implements VisualizationSink {
  private staticLogged = false;
  private disabled = false;

  constructor(
    private readonly channel: LogChannel,
    private readonly onStatus: (status: RerunSinkStatus) => void,
    private readonly encoder: BrowserRerunEncoder,
  ) {}

  async handleEvent(event: SceneEvent): Promise<void> {
    if (this.disabled) {
      return;
    }
    try {
      if (!this.staticLogged) {
        this.sendChunks(this.encoder.encodeStaticScene());
        this.staticLogged = true;
      }
      this.sendChunks(await this.encoder.encodeEvent(event));
      this.onStatus({ state: "ready", message: "Rerun channel ready" });
    } catch (error) {
      this.disabled = true;
      const message = error instanceof Error ? error.message : String(error);
      this.onStatus({ state: "error", message });
    }
  }

  dispose(): void {
    this.channel.close();
  }

  private sendChunks(chunks: EncodedRerunChunk[]): void {
    for (const chunk of chunks) {
      if (chunk.kind === "rrd") {
        this.channel.send_rrd(chunk.bytes);
      } else {
        this.channel.send_table(chunk.bytes);
      }
    }
  }
}
