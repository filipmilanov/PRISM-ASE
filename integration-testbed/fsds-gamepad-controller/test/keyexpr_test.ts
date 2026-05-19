import { assertEquals, assertThrows } from "jsr:@std/assert@1";

import { buildTopicKeyExpr, ddsTypeNameFromRosType } from "../src/keyexpr.ts";

Deno.test("buildTopicKeyExpr matches FSDS control topic contract", () => {
  assertEquals(
    buildTopicKeyExpr({
      domainId: 42,
      rosName: "/fsds/control_command",
      ddsTypeName: "fs_msgs::msg::dds_::ControlCommand_",
      typeHash: "RIHS01_8017541b748d956d6360e1fe2bd17d04a4c9aa148436cabda1f3c5bbc7dfc62e",
    }),
    "42/fsds/control_command/fs_msgs::msg::dds_::ControlCommand_/RIHS01_8017541b748d956d6360e1fe2bd17d04a4c9aa148436cabda1f3c5bbc7dfc62e",
  );
});

Deno.test("ddsTypeNameFromRosType handles message types", () => {
  assertEquals(
    ddsTypeNameFromRosType("fs_msgs/ControlCommand"),
    "fs_msgs::msg::dds_::ControlCommand_",
  );
});

Deno.test("buildTopicKeyExpr rejects malformed type hashes", () => {
  assertThrows(() =>
    buildTopicKeyExpr({
      domainId: 42,
      rosName: "/fsds/control_command",
      ddsTypeName: "fs_msgs::msg::dds_::ControlCommand_",
      typeHash: "bad",
    })
  );
});
