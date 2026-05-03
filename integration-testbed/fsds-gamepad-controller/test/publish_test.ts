import { assertEquals } from "jsr:@std/assert@1";

import { ZenohControlPublisher } from "../src/publish.ts";

Deno.test("ZenohControlPublisher builds rmw_zenoh-compatible 33-byte attachment", () => {
  const publisher = new ZenohControlPublisher(
    { put: () => Promise.resolve(), close: () => Promise.resolve() },
    "42/fsds/control_command/fs_msgs::msg::dds_::ControlCommand_/RIHS01_8017541b748d956d6360e1fe2bd17d04a4c9aa148436cabda1f3c5bbc7dfc62e",
    "manual_controller",
    new Uint8Array(16).fill(7),
  );
  const attachment = publisher.buildAttachment();
  assertEquals(attachment.byteLength, 33);
  assertEquals(attachment[16], 16);
  assertEquals([...attachment.slice(17)], [...new Uint8Array(16).fill(7)]);
});
