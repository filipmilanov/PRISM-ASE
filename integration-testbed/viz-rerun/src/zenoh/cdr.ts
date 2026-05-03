import { parse } from "@foxglove/rosmsg";
import { MessageReader as FoxgloveReader } from "@foxglove/rosmsg2-serialization";

import { SCHEMAS } from "../../../zenoh-cli/src/generated/schemas";

export interface MessageReader {
  readMessage(buffer: ArrayBufferView | ArrayBuffer): unknown;
}

const readerCache = new Map<string, FoxgloveReader>();

function defsFor(typeName: string) {
  const text = SCHEMAS[typeName];
  if (!text) {
    throw new Error(`no schema for '${typeName}'`);
  }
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
