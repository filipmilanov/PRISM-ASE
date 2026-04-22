import { assertEquals } from "jsr:@std/assert@1";

import { defaultZenohUrl, zenohUrlFromLocation } from "../src/zenoh-url.ts";

Deno.test("defaultZenohUrl prefers ws on http pages", () => {
  assertEquals(defaultZenohUrl({ hostname: "localhost", protocol: "http:" }), "ws://localhost:10000");
});

Deno.test("defaultZenohUrl prefers wss on https pages", () => {
  assertEquals(defaultZenohUrl({ hostname: "prism.local", protocol: "https:" }), "wss://prism.local:10000");
});

Deno.test("zenohUrlFromLocation uses query override when present", () => {
  assertEquals(
    zenohUrlFromLocation({
      hostname: "localhost",
      protocol: "http:",
      search: "?zenoh=ws://127.0.0.1:7777",
    }),
    "ws://127.0.0.1:7777",
  );
});
