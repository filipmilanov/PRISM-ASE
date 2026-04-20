import { assert, assertEquals } from "jsr:@std/assert@1";

import type { ProtocolContract } from "../../zenoh-cli/src/contract.ts";
import { LiveStream, topicKeyForKeyExpr, wildcardForTopics } from "../src/live-stream.ts";
import type { CarDatum, ConeDatum, Point2D } from "../src/types.ts";

const TOPICS: ProtocolContract["zenoh"]["topics"] = {
  cones:
    "42/cones/prism_msgs::msg::dds_::ConeArray_/RIHS01_25959da822d74a91a7d4c8ad8178b599e2d0da93935893e14b184b1d26478537",
  carstate:
    "42/carstate/prism_msgs::msg::dds_::CarState_/RIHS01_e83bcebc471377f5142d5d764ad455a0cf12e2e90a13b6fcd19d47bc13299281",
  global_path:
    "42/paths/global_path/nav_msgs::msg::dds_::Path_/RIHS01_1957a5bb3cee5da65c4e52e52b65a93df227efce4c20f8458b36e73066ca334b",
};

Deno.test("wildcardForTopics narrows the wildcard to the shared topic namespace", () => {
  assertEquals(wildcardForTopics(TOPICS), "42/**");
});

Deno.test("topicKeyForKeyExpr matches typed descendants of the configured topic keyexpr", () => {
  assertEquals(
    topicKeyForKeyExpr(
      TOPICS,
      `${TOPICS.global_path}/publisher/abcd`,
    ),
    "global_path",
  );
});

Deno.test("topicKeyForKeyExpr rejects unrelated key expressions", () => {
  assertEquals(topicKeyForKeyExpr(TOPICS, "42/prism/adapter/get_parameters"), null);
});

Deno.test({
  name: "LiveStream receives cones path and carstate from a running stack",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    if (Deno.env.get("PRISM_VIZ_LIVE_TEST") !== "1") {
      return;
    }

    const contract = JSON.parse(
      await Deno.readTextFile(new URL("../../contracts/protocol.json", import.meta.url)),
    ) as ProtocolContract;

    let cones: ConeDatum[] = [];
    let path: Point2D[] = [];
    let car: CarDatum | null = null;
    let live = false;

    const stream = new LiveStream("ws://127.0.0.1:10000", contract, {
      onStatus: (state) => {
        if (state === "live") {
          live = true;
        }
      },
      onCones: (samples) => {
        cones = samples;
      },
      onPath: (samples) => {
        path = samples;
      },
      onCar: (sample) => {
        car = sample;
      },
    });

    try {
      await stream.start();
      const deadline = Date.now() + 15000;
      while ((!live || cones.length === 0 || path.length === 0 || car === null) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    } finally {
      await stream.stop();
    }

    assert(live);
    assert(cones.length > 0);
    assert(path.length > 0);
    assert(car !== null);
  },
});
