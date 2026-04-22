import { Config, Sample, Session } from "npm:@eclipse-zenoh/zenoh-ts@1.9.0";

import { hex, loadProbeContract } from "./common.ts";

const probeContract = await loadProbeContract();
const topicKeyexpr = probeContract.zenoh.topics.test_topic;
await using session = await Session.open(new Config("ws/zenohd:10000"));
const subscriber = await session.declareSubscriber(topicKeyexpr);
const receiver = subscriber.receiver();

for await (const sample of receiver) {
  const message = sample as Sample;
  console.log(JSON.stringify({
    kind: "topic_sample",
    keyexpr: message.keyexpr().toString(),
    payload_hex: hex(message.payload().toBytes()),
    payload_text: message.payload().toString(),
    attachment_hex: message.attachment() ? hex(message.attachment()!.toBytes()) : "",
  }));
  break;
}

await subscriber.undeclare();
