# PRISM Rerun Visualization

`viz-rerun` is a prototype Vite/React application for the integration testbed. The browser connects directly to the Zenoh remote API with `zenoh-ts`, decodes the existing CDR payloads, and normalizes `/cones`, `/paths/global_path`, and `/carstate`.

![viz-rerun screenshot](./viz-rerun-screenshot.png)

The app is structured around a renderer-neutral boundary:

```text
Zenoh LiveStream -> SceneEvent -> VisualizationSink
```

The React sidebar is separate from the Rerun view and still works when the byte channel is unavailable.

## Run

From `integration-testbed`:

```sh
./run_stack.sh --target rerun
```

For a local browser workflow, use `./run_viz_rerun_local.sh` from `integration-testbed` to start the backend stack in Docker and run `viz-rerun` locally via `npm`. Use `./run_viz_rerun_docker.sh` when you want the full Dockerized setup.

You can bound live Rerun history with `rerun_epoch_ms=<milliseconds>` in the URL, for example `?zenoh=ws://127.0.0.1:10000&rerun_epoch_ms=600000`.

Open:

```text
http://localhost:8081/?zenoh=ws://127.0.0.1:10000
```

Trace logging:

```text
http://localhost:8081/?zenoh=ws://127.0.0.1:10000&trace=1
```

## Query Parameters

- `zenoh`: Zenoh WebSocket URL. Defaults to `ws://<browser-hostname>:10000`.
- `trace=1`: enable browser console tracing for Zenoh connection/sample flow.
- `skip_decode=1`: keep the connection path alive but skip CDR decoding.
- `skip_samples=1`: decode samples but skip normalized scene event handling.

## Browser-Only Rerun Encoding

The Rerun viewer package is pinned to `@rerun-io/web-viewer@0.31.3`. The published package embeds the viewer and exposes `WebViewer.open_channel`, but the channel accepts only RRD/table bytes via `LogChannel.send_rrd` and `LogChannel.send_table`.

The npm package does not include browser-side archetype builders or an encoder for Points3D, LineStrips3D, Boxes3D, Transform3D, Scalars, or TextLog. `rerun-wasm-encoder` fills that gap with a browser-only Rust/WASM encoder built from the lower-level Rerun crates:

```text
src/rerun/RerunEncoder.ts
  -> src/rerun/wasm/prism_rerun_wasm_encoder.js
  -> rerun-wasm-encoder/src/lib.rs
  -> re_chunk + re_log_encoding + re_log_types + re_sdk_types
```

Each `LogChannel.send_rrd` call receives a complete RRD stream beginning with the `RRF2` header. The WebViewer rejected append-only fragments from one long-lived encoder after the first send because subsequent fragments start with message framing bytes, not the RRD file header.

The generated ESM/WASM bindings under `src/rerun/wasm` are committed so the Node-only Docker build can bundle the app without installing Rust. When changing the Rust encoder, regenerate them locally:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.108 --locked
npm run wasm:build
```

The embedded Rerun blueprint is generated from source in `public/blueprints/build_layout.py`. To regenerate the saved `.rbl` after editing the layout source, run:

```sh
npm run blueprint:build
```

No Rerun sidecar, ingest service, ROS bridge, Foxglove bridge, or local Rerun proxy is used.

## Development

```sh
npm install
npm run typecheck
npm run test
npm run build
```

The app imports CDR helpers from `../zenoh-cli/src`, so Vite allows filesystem access to the parent integration-testbed directory.

The Vite config uses `vite-plugin-wasm` because `@eclipse-zenoh/zenoh-ts` imports its key-expression WASM module through the ESM integration path that Vite does not handle by default.

## Troubleshooting

- If the 3D view is blank, confirm that the browser is connected to the Zenoh
  WebSocket and that live samples are being published.
- If `npm run build` fails, regenerate the committed WASM bindings only after
  installing the Rust toolchain, the `wasm32-unknown-unknown` target, and
  `wasm-bindgen-cli`.
- If the local browser workflow behaves differently from Docker, use
  `./run_viz_rerun_local.sh` for the split backend/frontend setup.
