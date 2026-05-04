# viz-web

Browser viewer for the integration testbed.

The `viz-web` container serves a browser UI that connects directly to the Zenoh remote API over WebSocket, subscribes to `/cones`, `/paths/global_path`, and `/carstate`, decodes the ROS payloads in-browser, and renders the track with D3/SVG.

The same browser session can also call `/prism/adapter/get_parameters`, `/prism/adapter/set_parameters`, and `/prism/adapter/describe_parameters`. The current UI exposes this as a `velocity_desired` control so the browser can validate the full read/write adapter path without any application-side bridge.

There is no application-side bridge in `viz-web`. The container only serves static assets on `:8080`; the browser opens the Zenoh WebSocket itself on `:10000`.

## Screenshot

The screenshot below shows the `viz-web` browser UI for the integration testbed.

![viz-web browser UI](viz-web.png)

## Run

From `integration-testbed/`:

```sh
docker compose build viz-web
docker compose up -d zenohd mock-stack adapter-node viz-web
```

Open:

```text
http://localhost:8080
```

The page defaults to `ws://localhost:10000`. Override the Zenoh endpoint with a query parameter if needed:

```text
http://localhost:8080/?zenoh=ws://127.0.0.1:10000
```

For the adapter service controls:

- leave the auth token field empty when `PRISM_API_KEY` is unset in debug mode
- provide the matching token when `adapter-node` is running with `PRISM_API_KEY` configured
- click `Refresh` to load the current `velocity_desired` value and descriptor range
- click `Apply` to update `velocity_desired` and watch the live speed card follow `/carstate.velocity.linear.x`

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

## Troubleshooting

- If the page never reaches `Live`, confirm that `zenohd`, `mock-stack`, and
  `adapter-node` are running and that `ws://127.0.0.1:10000` is reachable.
- If adapter actions fail, make sure the auth token matches the current
  `PRISM_API_KEY` value or leave it empty in debug mode.
- If the rendered track looks empty, verify that the backend is publishing
  `/cones`, `/paths/global_path`, and `/carstate`.
