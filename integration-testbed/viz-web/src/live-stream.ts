import type { Sample, Subscriber } from "@eclipse-zenoh/zenoh-ts";

import { getReader } from "../../zenoh-cli/src/cdr.ts";
import type { ProtocolContract } from "../../zenoh-cli/src/contract.ts";
import { openSession } from "../../zenoh-cli/src/zenoh-client.ts";
import { normalizeCarState, normalizeCones, normalizeGlobalPath } from "./normalize.ts";
import type { CarDatum, ConeDatum, ConnectionState, Point2D } from "./types.ts";

type StreamListeners = {
  onStatus: (state: ConnectionState, message: string) => void;
  onCones: (cones: ConeDatum[]) => void;
  onPath: (path: Point2D[]) => void;
  onCar: (car: CarDatum) => void;
};

const BROWSER_WINDOW = typeof window === "undefined" ? null : window;
const SEARCH_PARAMS = BROWSER_WINDOW === null ? null : new URLSearchParams(BROWSER_WINDOW.location.search);
const TRACE_ENABLED = SEARCH_PARAMS?.get("trace") === "1";
const SKIP_SAMPLE_DECODE = SEARCH_PARAMS?.get("skip_decode") === "1";
const SKIP_SAMPLE_PROCESSING = SEARCH_PARAMS?.get("skip_samples") === "1";
installWebSocketProbe();

export class LiveStream {
  private closed = false;
  private liveSeen = false;
  private reconnectHandle: ReturnType<typeof setTimeout> | null = null;
  private session: Awaited<ReturnType<typeof openSession>> | null = null;
  private subscribers: Subscriber[] = [];

  constructor(
    private readonly routerUrl: string,
    private readonly contract: ProtocolContract,
    private readonly listeners: StreamListeners,
    private readonly reconnectDelayMs = 2000,
  ) {}

  async start(): Promise<void> {
    this.closed = false;
    await this.connect();
  }

  async stop(): Promise<void> {
    this.closed = true;
    this.clearReconnect();
    await this.disconnect();
  }

  getSession() {
    return this.session;
  }

  private async connect(): Promise<void> {
    this.listeners.onStatus("connecting", `Connecting to ${this.routerUrl}`);
    try {
      trace(`openSession ${this.routerUrl}`);
      this.session = await openSession(this.routerUrl);
      installSessionTrace(this.session);
      trace("openSession succeeded");
      this.liveSeen = false;
      await this.subscribeWildcard();

      if (!this.liveSeen) {
        trace("wildcard subscription succeeded");
        this.listeners.onStatus("connecting", "Connected. Waiting for topic data...");
      }
    } catch (error) {
      traceError("connect failed", error);
      await this.retry(error);
    }
  }

  private async retry(error: unknown): Promise<void> {
    await this.disconnect();
    if (this.closed) {
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    trace(`retry scheduled after failure: ${message}`);
    this.listeners.onStatus("error", `Connection failed: ${message}. Retrying...`);
    this.clearReconnect();
    this.reconnectHandle = setTimeout(() => {
      void this.connect();
    }, this.reconnectDelayMs);
  }

  private clearReconnect(): void {
    if (this.reconnectHandle !== null) {
      clearTimeout(this.reconnectHandle);
      this.reconnectHandle = null;
    }
  }

  private async disconnect(): Promise<void> {
    for (const subscriber of this.subscribers.splice(0)) {
      try {
        await subscriber.undeclare();
        trace("subscriber.undeclare() completed");
      } catch (error) {
        traceError("subscriber.undeclare() failed", error);
      }
    }
    if (this.session) {
      try {
        await this.session.close();
        trace("session.close() completed");
      } catch (error) {
        traceError("session.close() failed", error);
      } finally {
        this.session = null;
      }
    }
  }

  private async subscribeWildcard(): Promise<void> {
    if (!this.session) {
      throw new Error("session is not initialized");
    }
    const wildcardKeyExpr = wildcardForTopics(this.contract.zenoh.topics);
    trace(`subscribeWildcard ${wildcardKeyExpr}`);
    const subscriber = await this.session.declareSubscriber(wildcardKeyExpr, {
      handler: (sample) => {
        try {
          this.handleSample(sample);
        } catch (error) {
          traceError("sample handling failed", error);
        }
      },
    });
    this.subscribers.push(subscriber);
    trace(`subscribeWildcard succeeded ${wildcardKeyExpr}`);
  }

  private handleSample(sample: Sample): void {
    const keyExpr = sample.keyexpr().toString();
    const topicKey = topicKeyForKeyExpr(this.contract.zenoh.topics, keyExpr);
    if (!topicKey) {
      trace(`sample ignored unknown ${keyExpr}`);
      return;
    }

    trace(`${SKIP_SAMPLE_DECODE ? "raw sample received" : "sample received"} ${topicKey}`);
    if (SKIP_SAMPLE_DECODE) {
      this.noteLiveSeen(topicKey);
      return;
    }

    const reader = readerForTopic(topicKey);
    if (!reader) {
      trace(`sample ignored missing reader ${topicKey}`);
      return;
    }
    const bytes = sample.payload().toBytes();
    const message = reader.readMessage(bytes) as Record<string, unknown>;
    const startedAt = performance.now();
    if (SKIP_SAMPLE_PROCESSING) {
      trace(`sample processing skipped ${topicKey}`);
    } else {
      switch (topicKey) {
        case "cones":
          this.listeners.onCones(normalizeCones(message));
          break;
        case "global_path":
          this.listeners.onPath(normalizeGlobalPath(message));
          break;
        case "carstate":
          this.listeners.onCar(normalizeCarState(message));
          break;
      }
    }
    const elapsedMs = performance.now() - startedAt;
    if (elapsedMs >= 10) {
      trace(`sample handler completed ${topicKey} elapsedMs=${elapsedMs.toFixed(1)}`);
    }
    this.noteLiveSeen(topicKey);
  }

  private noteLiveSeen(topicKey: keyof ProtocolContract["zenoh"]["topics"]): void {
    if (!this.liveSeen) {
      this.liveSeen = true;
      trace(`live seen on ${topicKey}`);
      this.listeners.onStatus("live", `Streaming live samples from ${this.routerUrl}`);
    }
  }
}

function readerForTopic(topicKey: keyof ProtocolContract["zenoh"]["topics"]) {
  switch (topicKey) {
    case "cones":
      return getReader("prism_msgs/ConeArray");
    case "global_path":
      return getReader("nav_msgs/Path");
    case "carstate":
      return getReader("prism_msgs/CarState");
  }
}

export function topicKeyForKeyExpr(
  topics: ProtocolContract["zenoh"]["topics"],
  keyExpr: string,
): keyof ProtocolContract["zenoh"]["topics"] | null {
  for (const topicKey of Object.keys(topics) as Array<keyof ProtocolContract["zenoh"]["topics"]>) {
    const configured = topics[topicKey];
    if (configured === keyExpr || keyExpr.startsWith(`${configured}/`)) {
      return topicKey;
    }
  }
  return null;
}

export function wildcardForTopics(topics: ProtocolContract["zenoh"]["topics"]): string {
  const values = Object.values(topics).filter((value) => value.length > 0);
  const firstKeyExpr = values[0];
  if (!firstKeyExpr) {
    throw new Error("protocol contract does not define zenoh topics");
  }
  const topicPaths = values.map((value) => {
    const segments = value.split("/");
    if (segments.length < 3) {
      throw new Error(`cannot derive wildcard key expression from '${value}'`);
    }
    return segments.slice(0, -2);
  });
  const firstTopicPath = topicPaths[0];
  if (!firstTopicPath) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`);
  }
  const commonPath = [...firstTopicPath];
  while (
    commonPath.length > 0 &&
    topicPaths.some((path) =>
      path.length < commonPath.length ||
      path.slice(0, commonPath.length).join("/") !== commonPath.join("/")
    )
  ) {
    commonPath.pop();
  }
  if (commonPath.length === 0) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`);
  }
  // The browser remote-api path reliably streams samples for the broad domain wildcard,
  // while the narrower 42/*/** form can declare successfully but stall without data.
  return `${commonPath.join("/")}/**`;
}

function trace(message: string): void {
  if (!TRACE_ENABLED) {
    return;
  }
  console.info(`[live-stream] ${message}`);
}

function traceError(prefix: string, error: unknown): void {
  if (!TRACE_ENABLED) {
    return;
  }
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`[live-stream] ${prefix}: ${message}`);
}

function installWebSocketProbe(): void {
  if (!TRACE_ENABLED || BROWSER_WINDOW === null) {
    return;
  }
  const markedWebSocket =
    BROWSER_WINDOW.WebSocket as typeof WebSocket & { __prismProbeInstalled?: boolean };
  if (markedWebSocket.__prismProbeInstalled) {
    return;
  }

  const NativeWebSocket = BROWSER_WINDOW.WebSocket;
  let nextSocketId = 1;

  class ProbedWebSocket extends NativeWebSocket {
    readonly probeId: number;

    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.probeId = nextSocketId++;
      trace(`[ws#${this.probeId}] construct ${String(url)}`);
      this.addEventListener("open", () => {
        trace(`[ws#${this.probeId}] open`);
      });
      this.addEventListener("message", (event) => {
        trace(`[ws#${this.probeId}] recv ${describeWebSocketData(event.data)}`);
      });
      this.addEventListener("error", () => {
        trace(`[ws#${this.probeId}] error`);
      });
      this.addEventListener("close", (event) => {
        trace(`[ws#${this.probeId}] close code=${event.code} clean=${event.wasClean}`);
      });
    }

    override send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void {
      trace(`[ws#${this.probeId}] send ${describeWebSocketData(data)}`);
      super.send(data);
    }
  }

  (ProbedWebSocket as typeof WebSocket & { __prismProbeInstalled?: boolean }).__prismProbeInstalled = true;
  BROWSER_WINDOW.WebSocket = ProbedWebSocket as typeof WebSocket;
}

function installSessionTrace(session: Awaited<ReturnType<typeof openSession>>): void {
  if (!TRACE_ENABLED) {
    return;
  }
  const tracedSession = session as any;
  if (tracedSession.__prismSessionTraceInstalled || !tracedSession.inner) {
    return;
  }
  tracedSession.__prismSessionTraceInstalled = true;
  const inner = tracedSession.inner as {
    nextMessageId?: number;
    messageResponseTimeoutMs?: number;
    pendingMessageResponses?: Map<number, unknown>;
    sendRequest?: (...args: unknown[]) => Promise<unknown>;
  };
  const pending = inner.pendingMessageResponses;
  if (pending) {
    const originalSet = pending.set.bind(pending);
    const originalDelete = pending.delete.bind(pending);
    pending.set = ((key: number, value: unknown) => {
      trace(`[session] pending.set seq=${key} size->${pending.size + 1}`);
      return originalSet(key, value);
    }) as typeof pending.set;
    pending.delete = ((key: number) => {
      trace(`[session] pending.delete seq=${key} had=${pending.has(key)} size->${Math.max(0, pending.size - (pending.has(key) ? 1 : 0))}`);
      return originalDelete(key);
    }) as typeof pending.delete;
  }
  if (inner.sendRequest) {
    const originalSendRequest = inner.sendRequest.bind(inner);
    inner.sendRequest = (async (...args: unknown[]) => {
      const msg = args[0] as { outMessageId?: number };
      const seq = inner.nextMessageId ?? -1;
      const timeoutMs = inner.messageResponseTimeoutMs ?? -1;
      const startedAt = performance.now();
      trace(`[session] sendRequest start out=${msg?.outMessageId ?? "?"} seq=${seq} timeoutMs=${timeoutMs}`);
      try {
        const result = await originalSendRequest(...args);
        trace(`[session] sendRequest resolved seq=${seq} elapsedMs=${(performance.now() - startedAt).toFixed(1)}`);
        return result;
      } catch (error) {
        traceError(
          `[session] sendRequest rejected seq=${seq} elapsedMs=${(performance.now() - startedAt).toFixed(1)}`,
          error,
        );
        throw error;
      }
    }) as typeof inner.sendRequest;
  }
}

function describeWebSocketData(data: unknown): string {
  if (typeof data === "string") {
    return `text len=${data.length} ${JSON.stringify(data.slice(0, 80))}`;
  }
  if (data instanceof Blob) {
    return `blob size=${data.size}`;
  }
  const bytes = coerceToUint8Array(data);
  if (!bytes) {
    return `unknown ${Object.prototype.toString.call(data)}`;
  }
  return `bin len=${bytes.length} head=${formatBytes(bytes, 16)}`;
}

function coerceToUint8Array(data: unknown): Uint8Array | null {
  if (data instanceof Uint8Array) {
    return data;
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}

function formatBytes(bytes: Uint8Array, limit: number): string {
  const slice = bytes.slice(0, limit);
  const head = Array.from(slice, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
  return bytes.length > limit ? `${head} ...` : head;
}
