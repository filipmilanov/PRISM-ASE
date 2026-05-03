import { parse } from "@foxglove/rosmsg";
import {
  MessageReader as FoxgloveReader,
  MessageWriter as FoxgloveWriter,
} from "@foxglove/rosmsg2-serialization";

import { SCHEMAS } from "./generated/schemas.ts";

export interface MessageReader {
  readMessage(buffer: ArrayBufferView | ArrayBuffer): unknown;
}

export interface MessageWriter {
  writeMessage(message: unknown): Uint8Array;
}

const readerCache = new Map<string, FoxgloveReader>();
const writerCache = new Map<string, FoxgloveWriter>();

function defsFor(typeName: string) {
  const text = SCHEMAS[typeName];
  if (!text) throw new Error(`no schema for '${typeName}'. Run 'deno task collect-schemas'.`);
  return parse(text, { ros2: true });
}

export function getReader(typeName: string): MessageReader {
  let reader = readerCache.get(typeName);
  if (!reader) {
    reader = new FoxgloveReader(defsFor(typeName));
    readerCache.set(typeName, reader);
  }
  return reader as unknown as MessageReader;
}

export function getWriter(typeName: string): MessageWriter {
  let writer = writerCache.get(typeName);
  if (!writer) {
    writer = new FoxgloveWriter(defsFor(typeName));
    writerCache.set(typeName, writer);
  }
  return writer as unknown as MessageWriter;
}

export function knownTypes(): string[] {
  return Object.keys(SCHEMAS).sort();
}
