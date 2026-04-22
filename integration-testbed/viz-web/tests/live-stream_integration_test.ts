import { assert, assertEquals } from "jsr:@std/assert@1";

import { loadContract } from "../../zenoh-cli/src/contract.ts";
import { LiveStream, topicKeyForKeyExpr, wildcardForTopics } from "../src/live-stream.ts";
import type { CarDatum, ConeDatum, Point2D } from "../src/types.ts";

const CONTRACT = await loadContract();
const TOPICS = CONTRACT.zenoh.topics;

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

    let cones: ConeDatum[] = [];
    let path: Point2D[] = [];
    let car: CarDatum | null = null;
    let live = false;

    const stream = new LiveStream("ws://127.0.0.1:10000", CONTRACT, {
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
