import {
  Config,
  QueryTarget,
  Reply,
  ReplyError,
  Sample,
  Session,
  Subscriber,
} from "@eclipse-zenoh/zenoh-ts";
import { Duration } from "typed-duration";

const { milliseconds } = Duration;
// Browser-side subscriber declarations on the pinned stack can take well over 15s
// by the third sequential declareSubscriber() on the same session.
export const DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS = 30000;

export interface MessageReader {
  readMessage(buffer: ArrayBufferView | ArrayBuffer): unknown;
}

export interface MessageWriter {
  writeMessage(message: unknown): Uint8Array;
}

export interface ServiceTransport {
  call(keyExpr: string, requestBytes: Uint8Array): Promise<Uint8Array>;
}

export type SubscribeHandler<T> = (message: T) => void | Promise<void>;

export async function openSession(routerUrl: string): Promise<Session> {
  const locator = routerUrl.replace(/^ws:\/\//, "ws/").replace(/^wss:\/\//, "wss/");
  return await Session.open(new Config(locator, DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS));
}

export async function subscribe<T>(
  session: Session,
  keyExpr: string,
  reader: MessageReader,
  handler: SubscribeHandler<T>,
): Promise<Subscriber> {
  return await session.declareSubscriber(keyExpr, {
    handler: async (sample: Sample) => {
      const bytes = sample.payload().toBytes();
      const decoded = reader.readMessage(bytes) as T;
      await handler(decoded);
    },
  });
}

export async function callService<Req, Resp>(
  transport: ServiceTransport,
  keyExpr: string,
  reqWriter: MessageWriter,
  respReader: MessageReader,
  request: Req,
): Promise<Resp> {
  const requestBytes = reqWriter.writeMessage(request);
  const replyBytes = await transport.call(keyExpr, requestBytes);
  return respReader.readMessage(replyBytes) as Resp;
}

export class ServiceCallError extends Error {
  constructor(message: string, readonly payload?: Uint8Array) {
    super(message);
    this.name = "ServiceCallError";
  }
}

export type ZenohQueryTransportOptions = {
  timeoutMs?: number;
  gid?: Uint8Array;
};

export class ZenohQueryTransport implements ServiceTransport {
  private nextSeq = 1n;
  private readonly gid: Uint8Array;
  private readonly timeoutMs: number;

  constructor(private readonly session: Session, opts: ZenohQueryTransportOptions = {}) {
    this.timeoutMs = opts.timeoutMs ?? 10000;
    if (opts.gid) {
      if (opts.gid.byteLength !== 16) {
        throw new Error(`client GID must be 16 bytes, got ${opts.gid.byteLength}`);
      }
      this.gid = opts.gid;
    } else {
      this.gid = new Uint8Array(16);
      crypto.getRandomValues(this.gid);
    }
  }

  // The pinned request attachment sample is 33 bytes:
  // LE int64 sequence, LE int64 timestamp, 1-byte GID length, 16-byte GID.
  buildAttachment(): Uint8Array {
    const seq = this.nextSeq++;
    const ts = BigInt(Date.now()) * 1_000_000n;
    const buf = new Uint8Array(33);
    const view = new DataView(buf.buffer);
    view.setBigInt64(0, seq, true);
    view.setBigInt64(8, ts, true);
    buf[16] = 16;
    buf.set(this.gid, 17);
    return buf;
  }

  async call(keyExpr: string, requestBytes: Uint8Array): Promise<Uint8Array> {
    const receiver = await this.session.get(keyExpr, {
      payload: requestBytes,
      attachment: this.buildAttachment(),
      timeout: milliseconds.of(this.timeoutMs),
      target: QueryTarget.ALL_COMPLETE,
    });
    if (!receiver) {
      throw new ServiceCallError(`session.get returned no receiver for ${keyExpr}`);
    }
    for await (const reply of receiver) {
      const result = (reply as Reply).result();
      if (result instanceof Sample) {
        return result.payload().toBytes();
      }
      if (result instanceof ReplyError) {
        throw new ServiceCallError(
          `service ${keyExpr} returned error: ${result.payload().toString()}`,
          result.payload().toBytes(),
        );
      }
    }
    throw new ServiceCallError(`no reply received for ${keyExpr}`);
  }
}
