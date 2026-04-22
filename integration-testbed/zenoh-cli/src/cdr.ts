import { parse } from "@foxglove/rosmsg";
import {
  MessageReader as FoxgloveReader,
  MessageWriter as FoxgloveWriter,
} from "@foxglove/rosmsg2-serialization";

import { SCHEMAS } from "./generated/schemas.ts";
import type { MessageReader, MessageWriter } from "./zenoh-client.ts";

const readerCache = new Map<string, FoxgloveReader>();
const writerCache = new Map<string, FoxgloveWriter>();

function defsFor(typeName: string) {
  const text = SCHEMAS[typeName];
  if (!text) {
    throw new Error(
      `no schema for '${typeName}'. Run 'deno task collect-schemas' before building.`,
    );
  }
  return parse(text, { ros2: true });
}

export function getReader(typeName: string): MessageReader {
  let r = readerCache.get(typeName);
  if (!r) {
    r = new FoxgloveReader(defsFor(typeName));
    readerCache.set(typeName, r);
  }
  return r as unknown as MessageReader;
}

export function getWriter(typeName: string): MessageWriter {
  let w = writerCache.get(typeName);
  if (!w) {
    w = new FoxgloveWriter(defsFor(typeName));
    writerCache.set(typeName, w);
  }
  return w as unknown as MessageWriter;
}

export function knownTypes(): string[] {
  return Object.keys(SCHEMAS);
}
