import type { Sample, Subscriber } from "@eclipse-zenoh/zenoh-ts";

import type { SceneEvent } from "../components/telemetry-view/domain/sceneEvents";
import { getReader } from "./cdr";
import { normalizeCarState, normalizeCones, normalizeGlobalPath } from "./normalize";
import type { ProtocolContract } from "./protocol";
import type { ConnectionState } from "./types";
import { openSession } from "./zenohClient";

type StreamListeners = {
  onEvent: (event: SceneEvent) => void;
  onStatus: (state: ConnectionState, message: string) => void;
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

  private async connect(): Promise<void> {
    this.emitStatus("connecting", `Connecting to ${this.routerUrl}`);
    try {
      trace(`openSession ${this.routerUrl}`);
      this.session = await openSession(this.routerUrl);
      installSessionTrace(this.session);
      this.liveSeen = false;
      await this.subscribeWildcard();
      if (!this.liveSeen) {
        this.emitStatus("connecting", "Connected. Waiting for topic data...");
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
    this.emitStatus("error", `Connection failed: ${message}. Retrying...`);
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
      } catch (error) {
        traceError("subscriber.undeclare() failed", error);
      }
    }
    if (this.session) {
      try {
        await this.session.close();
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
    const subscriber = await this.session.declareSubscriber(wildcardKeyExpr, {
      handler: (sample: Sample) => {
        try {
          this.handleSample(sample);
        } catch (error) {
          traceError("sample handling failed", error);
        }
      },
    });
    this.subscribers.push(subscriber);
  }

  private handleSample(sample: Sample): void {
    const keyExpr = sample.keyexpr().toString();
    const topicKey = topicKeyForKeyExpr(this.contract.zenoh.topics, keyExpr);
    if (!topicKey) {
      return;
    }
    if (SKIP_SAMPLE_DECODE) {
      this.noteLiveSeen(topicKey);
      return;
    }

    const reader = readerForTopic(topicKey);
    if (!reader) {
      return;
    }
    const message = reader.readMessage(sample.payload().toBytes()) as Record<string, unknown>;
    if (!SKIP_SAMPLE_PROCESSING) {
      switch (topicKey) {
        case "cones": {
          const cones = normalizeCones(message);
          this.listeners.onEvent({ type: "cones", cones, stampNs: null });
          break;
        }
        case "global_path": {
          const path = normalizeGlobalPath(message);
          this.listeners.onEvent({ type: "centerline", path, stampNs: null });
          break;
        }
        case "carstate": {
          this.listeners.onEvent({ type: "car", car: normalizeCarState(message) });
          break;
        }
      }
    }
    this.noteLiveSeen(topicKey);
  }

  private noteLiveSeen(topicKey: keyof ProtocolContract["zenoh"]["topics"]): void {
    if (!this.liveSeen) {
      this.liveSeen = true;
      trace(`live seen on ${topicKey}`);
      this.emitStatus("live", `Streaming live samples from ${this.routerUrl}`);
    }
  }

  private emitStatus(state: ConnectionState, message: string): void {
    this.listeners.onStatus(state, message);
    this.listeners.onEvent({ type: "status", state, message, receivedAtMs: Date.now() });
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
  return `${commonPath.join("/")}/**`;
}

function trace(message: string): void {
  if (TRACE_ENABLED) {
    console.info(`[live-stream] ${message}`);
  }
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
      this.addEventListener("open", () => trace(`[ws#${this.probeId}] open`));
      this.addEventListener("error", () => trace(`[ws#${this.probeId}] error`));
      this.addEventListener("close", (event) => {
        trace(`[ws#${this.probeId}] close code=${event.code} clean=${event.wasClean}`);
      });
    }
  }
  (ProbedWebSocket as typeof WebSocket & { __prismProbeInstalled?: boolean }).__prismProbeInstalled = true;
  BROWSER_WINDOW.WebSocket = ProbedWebSocket as typeof WebSocket;
}

function installSessionTrace(session: Awaited<ReturnType<typeof openSession>>): void {
  if (!TRACE_ENABLED) {
    return;
  }
  const tracedSession = session as unknown as {
    __prismSessionTraceInstalled?: boolean;
    inner?: {
      sendRequest?: (...args: unknown[]) => Promise<unknown>;
    };
  };
  if (tracedSession.__prismSessionTraceInstalled || !tracedSession.inner?.sendRequest) {
    return;
  }
  tracedSession.__prismSessionTraceInstalled = true;
  const originalSendRequest = tracedSession.inner.sendRequest.bind(tracedSession.inner);
  tracedSession.inner.sendRequest = async (...args: unknown[]) => {
    const startedAt = performance.now();
    try {
      const result = await originalSendRequest(...args);
      trace(`[session] sendRequest resolved elapsedMs=${(performance.now() - startedAt).toFixed(1)}`);
      return result;
    } catch (error) {
      traceError(`[session] sendRequest rejected elapsedMs=${(performance.now() - startedAt).toFixed(1)}`, error);
      throw error;
    }
  };
}
