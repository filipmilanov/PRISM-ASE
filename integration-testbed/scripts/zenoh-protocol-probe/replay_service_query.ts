import { Config, QueryTarget, Reply, ReplyError, Sample, Session } from "npm:@eclipse-zenoh/zenoh-ts@1.9.0";
import { Duration } from "npm:typed-duration@2.0.0";

import { hex, loadProbeContract, parseHex } from "./common.ts";

const { milliseconds } = Duration;

const requestHex = Deno.args[0];
const attachmentHex = Deno.args[1];
if (!requestHex || !attachmentHex) {
  throw new Error("usage: replay_service_query.ts <request-hex> <attachment-hex>");
}

const probeContract = await loadProbeContract();
const serviceKeyexpr = probeContract.zenoh.services.test_trigger;
await using session = await Session.open(new Config("ws/zenohd:10000"));
const receiver = await session.get(serviceKeyexpr, {
  payload: parseHex(requestHex),
  attachment: parseHex(attachmentHex),
  timeout: milliseconds.of(10000),
  target: QueryTarget.ALL_COMPLETE,
});

if (!receiver) {
  throw new Error("No receiver returned from session.get()");
}

for await (const reply of receiver) {
  const result = (reply as Reply).result();
  if (result instanceof Sample) {
    console.log(JSON.stringify({
      kind: "service_reply",
      keyexpr: result.keyexpr().toString(),
      payload_hex: hex(result.payload().toBytes()),
      payload_text: result.payload().toString(),
      attachment_hex: result.attachment() ? hex(result.attachment()!.toBytes()) : "",
    }));
  } else if (result instanceof ReplyError) {
    console.log(JSON.stringify({
      kind: "service_error",
      payload_hex: hex(result.payload().toBytes()),
      payload_text: result.payload().toString(),
    }));
  }
}
