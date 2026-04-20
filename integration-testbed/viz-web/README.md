# viz-web

Browser viewer for the integration testbed.

The `viz-web` container serves a browser UI that connects directly to the Zenoh remote API over WebSocket, subscribes to `/cones`, `/paths/global_path`, and `/carstate`, decodes the ROS payloads in-browser, and renders the track with D3/SVG.

There is no application-side bridge in `viz-web`. The container only serves static assets on `:8080`; the browser opens the Zenoh WebSocket itself on `:10000`.

## Run

From `integration-testbed/`:

```sh
docker compose build viz-web
docker compose up -d zenohd mock-stack viz-web
```

Open:

```text
http://localhost:8080
```

The page defaults to `ws://localhost:10000`. Override the Zenoh endpoint with a query parameter if needed:

```text
http://localhost:8080/?zenoh=ws://127.0.0.1:10000
```

To emit browser console tracing for `openSession`, sequential topic subscriptions, and raw WebSocket
frames from the real viewer path, add `trace=1`:

```text
http://localhost:8080/?zenoh=ws://127.0.0.1:10000&trace=1
```

## Development

The browser bundle and static assets are produced with:

```sh
deno task build
```

Checks and tests:

```sh
deno task check
deno task test
```

To run the live subscription test against a running local stack:

```sh
PRISM_VIZ_LIVE_TEST=1 deno test -A tests/live-stream_integration_test.ts
```
