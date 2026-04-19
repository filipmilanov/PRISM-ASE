import { assertEquals, assertThrows } from "jsr:@std/assert@1";

import {
  buildServiceKeyExpr,
  buildTopicKeyExpr,
  ddsTypeNameFromRosType,
} from "../src/keyexpr.ts";

Deno.test("buildTopicKeyExpr matches probe sample for std_msgs/String", () => {
  const got = buildTopicKeyExpr({
    domainId: 42,
    rosName: "/prism/test_topic",
    ddsTypeName: ddsTypeNameFromRosType("std_msgs/String", "msg"),
    typeHash: "RIHS01_df668c740482bbd48fb39d76a70dfd4bd59db1288021743503259e948f6b1a18",
  });
  assertEquals(
    got,
    "42/prism/test_topic/std_msgs::msg::dds_::String_/" +
      "RIHS01_df668c740482bbd48fb39d76a70dfd4bd59db1288021743503259e948f6b1a18",
  );
});

Deno.test("buildServiceKeyExpr matches probe sample for std_srvs/Trigger", () => {
  const got = buildServiceKeyExpr({
    domainId: 42,
    rosName: "/prism/test_trigger",
    ddsTypeName: ddsTypeNameFromRosType("std_srvs/Trigger", "srv"),
    typeHash: "RIHS01_eeff2cd6fa5ad9d27cdf4dec64818317839b62f212a91e6b5304b634b2062c5f",
  });
  assertEquals(
    got,
    "42/prism/test_trigger/std_srvs::srv::dds_::Trigger_/" +
      "RIHS01_eeff2cd6fa5ad9d27cdf4dec64818317839b62f212a91e6b5304b634b2062c5f",
  );
});

Deno.test("ddsTypeNameFromRosType handles msg and srv kinds", () => {
  assertEquals(
    ddsTypeNameFromRosType("prism_msgs/ConeArray", "msg"),
    "prism_msgs::msg::dds_::ConeArray_",
  );
  assertEquals(
    ddsTypeNameFromRosType("prism_msgs/SetParameters", "srv"),
    "prism_msgs::srv::dds_::SetParameters_",
  );
});

Deno.test("rejects ROS names without leading slash", () => {
  assertThrows(
    () =>
      buildTopicKeyExpr({
        domainId: 42,
        rosName: "cones",
        ddsTypeName: "prism_msgs::msg::dds_::ConeArray_",
        typeHash: "RIHS01_" + "0".repeat(64),
      }),
    Error,
    "must start with '/'",
  );
});

Deno.test("rejects malformed type hashes", () => {
  assertThrows(
    () =>
      buildServiceKeyExpr({
        domainId: 42,
        rosName: "/prism/adapter/get_parameters",
        ddsTypeName: "prism_msgs::srv::dds_::GetParameters_",
        typeHash: "deadbeef",
      }),
    Error,
    "RIHS01_",
  );
});
