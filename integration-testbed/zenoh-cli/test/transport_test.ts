import { assertEquals } from "jsr:@std/assert@1";

import { ZenohQueryTransport } from "../src/zenoh-client.ts";

const FIXED_GID = new Uint8Array([
  0x07, 0x7e, 0x4a, 0xc1, 0xa8, 0xae, 0xa7, 0x18,
  0x10, 0xaa, 0x28, 0xf3, 0x95, 0x41, 0xdb, 0x80,
]);

Deno.test("buildAttachment lays out int64 seq, int64 ts, length-prefixed 16-byte gid", () => {
  // deno-lint-ignore no-explicit-any
  const transport = new ZenohQueryTransport({} as any, { gid: FIXED_GID });
  const a1 = transport.buildAttachment();
  const a2 = transport.buildAttachment();

  assertEquals(a1.byteLength, 33);
  assertEquals(a2.byteLength, 33);

  const v1 = new DataView(a1.buffer, a1.byteOffset, a1.byteLength);
  const v2 = new DataView(a2.buffer, a2.byteOffset, a2.byteLength);

  assertEquals(v1.getBigInt64(0, true), 1n);
  assertEquals(v2.getBigInt64(0, true), 2n);

  assertEquals(a1[16], 16);
  assertEquals(a2[16], 16);
  assertEquals(a1.slice(17, 33), FIXED_GID);
  assertEquals(a2.slice(17, 33), FIXED_GID);

  if (v1.getBigInt64(8, true) <= 0n) {
    throw new Error("timestamp must be positive");
  }
});
