import { Config, QueryTarget, ReplyError, Sample, Session } from '@eclipse-zenoh/zenoh-ts'
import { Duration } from 'typed-duration'

const { milliseconds } = Duration
const DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS = 30000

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
    this.timeoutMs = opts.timeoutMs ?? 10000
    if (opts.gid) {
      if (opts.gid.byteLength !== 16) {
        throw new Error(`client GID must be 16 bytes, got ${opts.gid.byteLength}`)
      }
      this.gid = opts.gid
    } else {
      this.gid = new Uint8Array(16)
      crypto.getRandomValues(this.gid as Uint8Array<ArrayBuffer>)
    }
  }

  // copied from zenoh-cli
  buildAttachment(): Uint8Array {
    const seq = this.nextSeq++
    const ts = BigInt(Date.now()) * 1_000_000n
    const buf = new Uint8Array(33)
    const view = new DataView(buf.buffer)
    view.setBigInt64(0, seq, true)
    view.setBigInt64(8, ts, true)
    buf[16] = 16
    buf.set(this.gid, 17)
    return buf
  }

  async call(keyExpr: string, requestBytes: Uint8Array): Promise<Uint8Array> {
    const attachment = this.buildAttachment()
    const seq = new DataView(attachment.buffer).getBigInt64(0, true)

    console.info(
      `[zenoh-service] → REQUEST to ${keyExpr}`,
      `\n  Sequence: ${seq}`,
      `\n  Payload size: ${requestBytes.byteLength} bytes`,
      `\n  Timeout: ${this.timeoutMs}ms`,
    )

    const receiver = await this.session.get(keyExpr, {
      payload: requestBytes,
      attachment,
      timeout: milliseconds.of(this.timeoutMs),
      target: QueryTarget.ALL_COMPLETE,
    })

    if (!receiver) {
      console.error(`[zenoh-service] ✗ No receiver for ${keyExpr}`)
      throw new ServiceCallError(`session.get returned no receiver for ${keyExpr}`)
    }

    console.info(`[zenoh-service] Waiting for reply from ${keyExpr}...`)

    for await (const reply of receiver) {
      const result = reply.result()
      if (result instanceof Sample) {
        const responseBytes = result.payload().toBytes()
        console.info(
          `[zenoh-service] ← RESPONSE from ${keyExpr}`,
          `\n  Payload size: ${responseBytes.byteLength} bytes`,
          `\n  Round-trip complete`,
        )
        return responseBytes
      }
      if (result instanceof ReplyError) {
        console.error(
          `[zenoh-service] ✗ ERROR from ${keyExpr}`,
          `\n  Error: ${result.payload().toString()}`,
        )
        throw new ServiceCallError(
          `service ${keyExpr} returned error: ${result.payload().toString()}`,
          result.payload().toBytes(),
        )
      }
    }

    console.error(`[zenoh-service] ✗ No reply received from ${keyExpr}`)
    throw new ServiceCallError(`no reply received for ${keyExpr}`)
  }
}
