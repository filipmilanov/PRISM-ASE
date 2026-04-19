import { Config, Sample, Session, Subscriber } from "@eclipse-zenoh/zenoh-ts";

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
  return await Session.open(new Config(locator));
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
