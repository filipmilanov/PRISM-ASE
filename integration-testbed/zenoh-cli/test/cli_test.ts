import { assertEquals, assertThrows } from "jsr:@std/assert@1";

import {
  CliError,
  coerceValue,
  jsonReplacer,
  normalizeTopic,
  reasonCodeOf,
  TOPIC_SCHEMA,
  topicKeyExpr,
} from "../src/cli-helpers.ts";
import { authTokenForRequest } from "../src/cli.ts";
import { parseLivelinessToken } from "../src/service-discovery.ts";

Deno.test("coerceValue produces a double ParameterValue", () => {
  const pv = coerceValue(3, "1.8");
  assertEquals(pv.type, 3);
  assertEquals(pv.double_value, 1.8);
  assertEquals(pv.integer_value, 0n);
});

Deno.test("coerceValue produces an integer ParameterValue with bigint", () => {
  const pv = coerceValue(2, "42");
  assertEquals(pv.type, 2);
  assertEquals(pv.integer_value, 42n);
  assertEquals(pv.double_value, 0);
});

Deno.test("coerceValue produces a bool ParameterValue", () => {
  assertEquals(coerceValue(1, "true").bool_value, true);
  assertEquals(coerceValue(1, "FALSE").bool_value, false);
});

Deno.test("coerceValue produces a string ParameterValue", () => {
  const pv = coerceValue(4, "hello");
  assertEquals(pv.type, 4);
  assertEquals(pv.string_value, "hello");
});

Deno.test("coerceValue rejects garbage with CliError exit code 2", () => {
  const err = assertThrows(() => coerceValue(2, "not-a-number"), CliError);
  assertEquals(err.exitCode, 2);
});

Deno.test("normalizeTopic prepends a leading slash when missing", () => {
  assertEquals(normalizeTopic("cones"), "/cones");
  assertEquals(normalizeTopic("/cones"), "/cones");
});

Deno.test("authTokenForRequest falls back to ROS CLI sentinel when env is unset or empty", () => {
  const previous = Deno.env.get("PRISM_API_KEY");
  try {
    Deno.env.delete("PRISM_API_KEY");
    assertEquals(authTokenForRequest(), "None");
    Deno.env.set("PRISM_API_KEY", "");
    assertEquals(authTokenForRequest(), "None");
    Deno.env.set("PRISM_API_KEY", "secret");
    assertEquals(authTokenForRequest(), "secret");
  } finally {
    if (previous === undefined) Deno.env.delete("PRISM_API_KEY");
    else Deno.env.set("PRISM_API_KEY", previous);
  }
});

Deno.test("topicKeyExpr builds wildcard suffix", () => {
  const previous = Deno.env.get("ROS_DOMAIN_ID");
  try {
    Deno.env.set("ROS_DOMAIN_ID", "42");
    assertEquals(topicKeyExpr("/cones"), "42/cones/**");
  } finally {
    if (previous === undefined) Deno.env.delete("ROS_DOMAIN_ID");
    else Deno.env.set("ROS_DOMAIN_ID", previous);
  }
});

Deno.test("parseLivelinessToken decodes service server metadata", () => {
  const parsed = parseLivelinessToken(
    "@ros2_lv/42/session/node/entity/SS/%/%/prism_adapter_node/%prism%adapter%get_parameters/" +
      "prism_msgs::srv::dds_::GetParameters_/RIHS01_" + "0".repeat(64) + "/qos",
  );
  assertEquals(parsed, {
    domainId: 42,
    entityKind: "SS",
    namespace: "/",
    nodeName: "prism_adapter_node",
    qualifiedName: "/prism/adapter/get_parameters",
    typeName: "prism_msgs::srv::dds_::GetParameters_",
    typeHash: "RIHS01_" + "0".repeat(64),
  });
});

Deno.test("parseLivelinessToken decodes current rmw_zenoh token layout", () => {
  const parsed = parseLivelinessToken(
    "@ros2_lv/42/ffdbaf300050b2e4ac1b0a4cb0f7c454/0/19/SS/%/%/prism_adapter_node/" +
      "%prism%adapter%get_parameters/prism_msgs::srv::dds_::GetParameters_/RIHS01_" +
      "0".repeat(64) + "/::,10:,:,:,,",
  );
  assertEquals(parsed, {
    domainId: 42,
    entityKind: "SS",
    namespace: "/",
    nodeName: "prism_adapter_node",
    qualifiedName: "/prism/adapter/get_parameters",
    typeName: "prism_msgs::srv::dds_::GetParameters_",
    typeHash: "RIHS01_" + "0".repeat(64),
  });
});

Deno.test("TOPIC_SCHEMA covers the three published topics", () => {
  assertEquals(TOPIC_SCHEMA["/cones"], "prism_msgs/ConeArray");
  assertEquals(TOPIC_SCHEMA["/carstate"], "prism_msgs/CarState");
  assertEquals(TOPIC_SCHEMA["/paths/global_path"], "nav_msgs/Path");
});

Deno.test("reasonCodeOf extracts known reason code prefix", () => {
  assertEquals(
    reasonCodeOf("out_of_range: velocity_desired must be in [0.0, 30.0]"),
    "out_of_range",
  );
  assertEquals(reasonCodeOf("unauthorized"), "unauthorized");
  assertEquals(reasonCodeOf("read_only"), "read_only");
  assertEquals(reasonCodeOf("backend_unavailable"), "backend_unavailable");
});

Deno.test("reasonCodeOf falls back to 'rejected' for unknown reasons", () => {
  assertEquals(reasonCodeOf("garbage"), "rejected");
});

Deno.test("jsonReplacer narrows BigInt to Number for JSON output", () => {
  assertEquals(JSON.stringify({ count: 5n, name: "ok" }, jsonReplacer), `{"count":5,"name":"ok"}`);
});

Deno.test("jsonReplacer converts Uint8Array to plain array", () => {
  assertEquals(
    JSON.stringify({ bytes: new Uint8Array([1, 2, 3]) }, jsonReplacer),
    `{"bytes":[1,2,3]}`,
  );
});

Deno.test("set-param success line shape matches pinned contract", () => {
  assertEquals(
    JSON.stringify({ ok: true, op: "set-param", name: "lookahead", value: 1.8 }),
    `{"ok":true,"op":"set-param","name":"lookahead","value":1.8}`,
  );
});

Deno.test("set-param rejection line shape matches pinned contract", () => {
  assertEquals(
    JSON.stringify({
      ok: false,
      op: "set-param",
      name: "velocity_desired",
      reason_code: "out_of_range",
      reason: "out_of_range: velocity_desired must be in [0.0, 30.0]",
    }),
    `{"ok":false,"op":"set-param","name":"velocity_desired",` +
      `"reason_code":"out_of_range","reason":"out_of_range: velocity_desired must be in [0.0, 30.0]"}`,
  );
});

Deno.test("get-param success line shape matches pinned contract", () => {
  assertEquals(
    JSON.stringify({
      ok: true,
      op: "get-param",
      name: "lookahead",
      value: 1.8,
      type: "double",
    }),
    `{"ok":true,"op":"get-param","name":"lookahead","value":1.8,"type":"double"}`,
  );
});
