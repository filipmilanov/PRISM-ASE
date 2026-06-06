import type { LogChannel } from '@rerun-io/web-viewer'

import type { SceneEvent, VisualizationSink } from '../domain/sceneEvents'
import type { BrowserRerunEncoder, EncodedRerunChunk } from './RerunEncoder'

export type RerunSinkStatus =
  | { state: 'ready'; message: string }
  | { state: 'error'; message: string }

export class RerunSink implements VisualizationSink {
  private staticLogged = false
  private disabled = false
  private buffer: SceneEvent[] = []
  private flushScheduled = false

  constructor(
    private readonly channel: LogChannel,
    private readonly onStatus: (status: RerunSinkStatus) => void,
    private readonly encoder: BrowserRerunEncoder,
  ) {}

  async handleEvent(event: SceneEvent): Promise<void> {
    if (this.disabled) {
      return
    }
    this.buffer.push(event)
    this.scheduleFlush()
  }

  dispose(): void {
    this.channel.close()
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) {
      return
    }
    this.flushScheduled = true
    requestAnimationFrame(() => {
      this.flushScheduled = false
      this.flush()
    })
  }

  private flush(): void {
    const batch = this.buffer.splice(0)
    if (batch.length === 0) {
      return
    }
    try {
      if (!this.staticLogged) {
        this.sendChunks(this.encoder.encodeStaticScene())
        this.staticLogged = true
      }
      this.sendChunks(this.encoder.encodeEventBatch(batch))
      this.onStatus({ state: 'ready', message: 'Rerun channel ready' })
    } catch (error) {
      this.disabled = true
      const message = error instanceof Error ? error.message : String(error)
      this.onStatus({ state: 'error', message })
    }
  }

  private sendChunks(chunks: EncodedRerunChunk[]): void {
    for (const chunk of chunks) {
      if (chunk.kind === 'rrd') {
        this.channel.send_rrd(chunk.bytes)
      } else {
        this.channel.send_table(chunk.bytes)
      }
    }
  }
}
