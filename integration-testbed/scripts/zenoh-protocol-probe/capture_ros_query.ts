import { Config, Query, Session } from "npm:@eclipse-zenoh/zenoh-ts@1.9.0";

import { hex, loadProbeContract } from "./common.ts";

const probeContract = await loadProbeContract();
const serviceKeyexpr = probeContract.zenoh.services.test_trigger;
await using session = await Session.open(new Config("ws/zenohd:10000"));
const queryable = await session.declareQueryable(serviceKeyexpr, {
  complete: true,
});

const receiver = queryable.receiver();
for await (const query of receiver) {
  const incoming = query as Query;
  const payload = incoming.payload();
  console.log(JSON.stringify({
    kind: "captured_query",
    keyexpr: incoming.keyExpr().toString(),
    payload_hex: payload ? hex(payload.toBytes()) : "",
    attachment_hex: incoming.attachment() ? hex(incoming.attachment()!.toBytes()) : "",
  }));
  await incoming.reply(serviceKeyexpr, new Uint8Array());
  break;
}

await queryable.undeclare();
