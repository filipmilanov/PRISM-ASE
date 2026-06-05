import { Config, QueryTarget, ReplyError, Sample, Session } from '@eclipse-zenoh/zenoh-ts'
import { Duration } from 'typed-duration'
import {
  NANOSECONDS_PER_MILLISECOND,
  ZENOH_CLIENT_GID_BYTES,
  ZENOH_QUERY_ATTACHMENT_BYTES,
  ZENOH_QUERY_GID_LENGTH_OFFSET,
  ZENOH_QUERY_GID_OFFSET,
  ZENOH_QUERY_SEQ_OFFSET,
  ZENOH_QUERY_TIMESTAMP_OFFSET,
  ZENOH_REMOTE_API_RESPONSE_TIMEOUT_MS,
  ZENOH_SERVICE_CALL_TIMEOUT_MS,
} from '../constants'

const { milliseconds } = Duration
const DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS = ZENOH_REMOTE_API_RESPONSE_TIMEOUT_MS

export interface MessageReader {
  readMessage(buffer: ArrayBufferView | ArrayBuffer | ArrayBufferLike): unknown
}

export interface MessageWriter {
  writeMessage(message: unknown): Uint8Array
}

export interface ServiceTransport {
  call(keyExpr: string, requestBytes: Uint8Array): Promise<Uint8Array>
}

export async function openSession(routerUrl: string): Promise<Session> {
  const locator = routerUrl.replace(/^ws:\/\//, 'ws/').replace(/^wss:\/\//, 'wss/')
  return await Session.open(new Config(locator, DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS))
}

export async function callService<Req, Resp>(
  transport: ServiceTransport,
  keyExpr: string,
  reqWriter: MessageWriter,
  respReader: MessageReader,
  request: Req,
): Promise<Resp> {
  const requestBytes = reqWriter.writeMessage(request)
  const replyBytes = await transport.call(keyExpr, requestBytes)
  return respReader.readMessage(replyBytes) as Resp
}

export class ServiceCallError extends Error {
  payload?: Uint8Array

  constructor(message: string, payload?: Uint8Array) {
    super(message)
    this.name = 'ServiceCallError'
    this.payload = payload
  }
}

export type ZenohQueryTransportOptions = {
  timeoutMs?: number
  gid?: Uint8Array
}

export class ZenohQueryTransport implements ServiceTransport {
  private nextSeq = 1n
  private gid: Uint8Array
  private timeoutMs: number
  private session: Session

  constructor(session: Session, opts: ZenohQueryTransportOptions = {}) {
    this.session = session
    this.timeoutMs = opts.timeoutMs ?? ZENOH_SERVICE_CALL_TIMEOUT_MS
    if (opts.gid) {
      if (opts.gid.byteLength !== ZENOH_CLIENT_GID_BYTES) {
        throw new Error(
          `client GID must be ${ZENOH_CLIENT_GID_BYTES} bytes, got ${opts.gid.byteLength}`,
        )
      }
      this.gid = opts.gid
    } else {
      this.gid = new Uint8Array(ZENOH_CLIENT_GID_BYTES)
      crypto.getRandomValues(this.gid as Uint8Array<ArrayBuffer>)
    }
  }

  // copied from zenoh-cli
  buildAttachment(): Uint8Array {
    const seq = this.nextSeq++
    const ts = BigInt(Date.now()) * BigInt(NANOSECONDS_PER_MILLISECOND)
    const buf = new Uint8Array(ZENOH_QUERY_ATTACHMENT_BYTES)
    const view = new DataView(buf.buffer)
    view.setBigInt64(ZENOH_QUERY_SEQ_OFFSET, seq, true)
    view.setBigInt64(ZENOH_QUERY_TIMESTAMP_OFFSET, ts, true)
    buf[ZENOH_QUERY_GID_LENGTH_OFFSET] = ZENOH_CLIENT_GID_BYTES
    buf.set(this.gid, ZENOH_QUERY_GID_OFFSET)
    return buf
  }

  async call(keyExpr: string, requestBytes: Uint8Array): Promise<Uint8Array> {
    const receiver = await this.session.get(keyExpr, {
      payload: requestBytes,
      attachment: this.buildAttachment(),
      timeout: milliseconds.of(this.timeoutMs),
      target: QueryTarget.ALL_COMPLETE,
    })
    if (!receiver) {
      throw new ServiceCallError(`session.get returned no receiver for ${keyExpr}`)
    }
    for await (const reply of receiver) {
      const result = reply.result()
      if (result instanceof Sample) {
        return result.payload().toBytes()
      }
      if (result instanceof ReplyError) {
        throw new ServiceCallError(
          `service ${keyExpr} returned error: ${result.payload().toString()}`,
          result.payload().toBytes(),
        )
      }
    }
    throw new ServiceCallError(`no reply received for ${keyExpr}`)
  }
}
