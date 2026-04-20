import { assertEquals, assertRejects } from "jsr:@std/assert@1";

import { loadContract } from "../src/contract.ts";

function withEnv(name: string, value: string, fn: () => Promise<void>): Promise<void> {
  const previous = Deno.env.get(name);
  Deno.env.set(name, value);
  return fn().finally(() => {
    if (previous === undefined) {
      Deno.env.delete(name);
    } else {
      Deno.env.set(name, previous);
    }
  });
}

Deno.test("loadContract accepts the concrete zenoh contract shape", async () => {
  const tempFile = await Deno.makeTempFile({ suffix: ".json" });
  await Deno.writeTextFile(tempFile, JSON.stringify({
    auth_token_field: "auth_token",
    interfaces: {
      topics: {
        cones: "prism_msgs/msg/ConeArray",
        carstate: "prism_msgs/msg/CarState",
        global_path: "nav_msgs/msg/Path",
      },
      services: {
        get_parameters: "prism_msgs/srv/GetParameters",
        set_parameters: "prism_msgs/srv/SetParameters",
        describe_parameters: "prism_msgs/srv/DescribeParameters",
      },
    },
    services: {
      get_parameters: "/prism/adapter/get_parameters",
      set_parameters: "/prism/adapter/set_parameters",
      describe_parameters: "/prism/adapter/describe_parameters",
    },
    topics: {
      cones: "/cones",
      carstate: "/carstate",
      global_path: "/paths/global_path",
    },
    cone_enums: {
      color: { UNKNOWN: 0 },
      source: { SENSOR: 0 },
    },
    zenoh: {
      topics: {
        cones: "42/cones/prism_msgs::msg::dds_::ConeArray_/RIHS01_" + "0".repeat(64),
      },
      services: {
        get_parameters:
          "42/prism/adapter/get_parameters/prism_msgs::srv::dds_::GetParameters_/RIHS01_" +
          "1".repeat(64),
      },
      reply_keyexpr_rule: "same_as_service_keyexpr",
      request_framing: {
        payload: "serialized ROS request body",
        attachment: "zenoh ext serialization of sequence_number, source_timestamp, source_gid",
      },
      reply_framing: {
        payload: "serialized ROS response body",
        attachment: "zenoh ext serialization of sequence_number, source_timestamp, source_gid",
      },
    },
  }));

  await withEnv("PRISM_PROTOCOL_CONTRACT_PATH", tempFile, async () => {
    const contract = await loadContract();
    assertEquals(contract.zenoh.reply_keyexpr_rule, "same_as_service_keyexpr");
    assertEquals(
      contract.zenoh.topics.cones,
      "42/cones/prism_msgs::msg::dds_::ConeArray_/RIHS01_" + "0".repeat(64),
    );
  });
});

Deno.test("loadContract rejects sentinel values anywhere in the contract", async () => {
  const tempFile = await Deno.makeTempFile({ suffix: ".json" });
  await Deno.writeTextFile(tempFile, JSON.stringify({
    auth_token_field: "auth_token",
    interfaces: {
      topics: {
        cones: "prism_msgs/msg/ConeArray",
        carstate: "prism_msgs/msg/CarState",
        global_path: "nav_msgs/msg/Path",
      },
      services: {
        get_parameters: "prism_msgs/srv/GetParameters",
        set_parameters: "prism_msgs/srv/SetParameters",
        describe_parameters: "prism_msgs/srv/DescribeParameters",
      },
    },
    services: {
      get_parameters: "/prism/adapter/get_parameters",
      set_parameters: "/prism/adapter/set_parameters",
      describe_parameters: "/prism/adapter/describe_parameters",
    },
    topics: {
      cones: "/cones",
      carstate: "/carstate",
      global_path: "/paths/global_path",
    },
    cone_enums: {
      color: { UNKNOWN: 0 },
      source: { SENSOR: 0 },
    },
    zenoh: {
      topics: {
        cones: "PHASE0_REQUIRED",
      },
      services: {},
      reply_keyexpr_rule: "same_as_service_keyexpr",
      request_framing: {
        payload: "serialized ROS request body",
        attachment: "zenoh ext serialization of sequence_number, source_timestamp, source_gid",
      },
      reply_framing: {
        payload: "serialized ROS response body",
        attachment: "zenoh ext serialization of sequence_number, source_timestamp, source_gid",
      },
    },
  }));

  await withEnv("PRISM_PROTOCOL_CONTRACT_PATH", tempFile, async () => {
    await assertRejects(
      () => loadContract(),
      Error,
      "PHASE0_REQUIRED",
    );
  });
});
