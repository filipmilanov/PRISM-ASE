# Rerun Org Browser Encoder Survey

## Scope

This follow-up checks the public repositories under `https://github.com/rerun-io` for code that can reduce the complexity of a browser-only Rerun encoder.

The original npm package spike remains accurate for published JavaScript packages: `@rerun-io/web-viewer` can receive RRD/table bytes, but does not expose a JS archetype encoder. This survey asks whether Rerun's open-source Rust/C++/Python repositories contain reusable pieces we can vendor or compile to WebAssembly.

## Repository Inventory

GitHub API enumeration on 2026-04-24 returned 134 public repositories for `rerun-io`. Most are dependency forks, examples for unrelated ML/CV demos, or viewer integrations that consume already-encoded RRD data.

Repositories reviewed as directly relevant:

| Repository | Relevance | Browser-only encoder usefulness |
| --- | --- | --- |
| `rerun-io/rerun` | Main SDK/viewer monorepo. | High. Contains Rust archetype definitions, chunk builders, RRD encoder, and web viewer source. |
| `rerun-io/web-viewer-example` | Vite example for `@rerun-io/web-viewer`. | Low. Opens hosted `.rrd` URLs only. |
| `rerun-io/web-viewer-react-example` | React wrapper example. | Low. Opens hosted `.rrd` URLs only. |
| `rerun-io/web-viewer-svelte-example` | Svelte wrapper example. | Low. Opens hosted `.rrd` URLs only. |
| `rerun-io/web-viewer-serve-example` | Python SDK logs into embedded web viewer. | Medium as API reference, but uses a Python sidecar and violates the browser-only constraint. |
| `rerun-io/gradio-rerun-viewer` | Gradio Rerun component. | Medium. Shows streaming already-encoded RRD bytes to the frontend, but Python produces the bytes. |
| `rerun-io/cpp-example-ros2-bridge` | ROS 2 to Rerun bridge using C++ SDK. | Medium for ROS-to-Rerun entity mapping, not browser encoding. |
| `rerun-io/cpp-example-ros-bridge` | ROS 1 variant of the bridge. | Medium for mapping patterns, not browser encoding. |
| `rerun-io/rerun-ros` | Rust ROS 2 bridge. | Low today. It is early-stage and does not yet perform the required Rerun logging conversions. |
| `rerun-io/cdr-encoding` | Rust CDR/Serde fork. | Low for this app because `viz-web` already has CDR readers through `zenoh-cli`; potentially useful only if we move ROS deserialization into Rust/WASM. |
| `rerun-io/arrow-rs`, `rerun-io/re_arrow2`, `rerun-io/arrow2-convert` | Arrow dependency forks. | Low direct usefulness; Rerun already wraps Arrow through its own crates. |
| `rerun-io/remote-logging-experiment` | Old remote logging experiment. | Low unless a deeper historical protocol investigation is needed. |

## Useful Code in `rerun-io/rerun`

The main repository is the only strong candidate for a browser-side encoder.

### `rerun_js/web-viewer`

This is the source of the npm package already inspected. It embeds the viewer and exposes:

```text
WebViewer.open_channel
LogChannel.send_rrd(Uint8Array)
LogChannel.send_table(Uint8Array)
```

It is receiver-side code only. It does not construct archetypes or encode log messages.

### `crates/store/re_sdk_types`

This crate defines Rerun archetypes, components, and datatypes. It includes the archetypes needed for the integration-testbed scene:

```text
definitions/rerun/archetypes/points3d.fbs
definitions/rerun/archetypes/line_strips3d.fbs
definitions/rerun/archetypes/boxes3d.fbs
definitions/rerun/archetypes/transform3d.fbs
definitions/rerun/archetypes/scalars.fbs
definitions/rerun/archetypes/text_log.fbs
```

The generated Rust API for `Points3D` implements `AsComponents`, which is the hook needed by `re_chunk::ChunkBuilder::with_archetype`.

The crate is plausible for WASM use. Its `uuid` dependency enables the `js` feature, and the crate avoids the full SDK's sink/thread machinery.

### `crates/store/re_chunk`

This crate builds Rerun `Chunk` values from entity paths, timepoints, and serialized component batches.

The relevant API is:

```rust
Chunk::builder(entity_path)
  .with_archetype_auto_row(timepoint, &rerun_archetype)
  .build()
```

`re_chunk` has a native-only `crossbeam` dependency gated behind:

```toml
[target.'cfg(not(target_arch = "wasm32"))'.dependencies]
crossbeam.workspace = true
```

That makes it a reasonable candidate for a WASM encoder dependency.

### `crates/store/re_log_encoding`

This crate encodes Rerun log messages into RRD bytes.

Its `Cargo.toml` says:

```toml
description = "Encode/decode and serialize/deserialize RRD streams"

[features]
encoder = ["re_log_types/serde"]
```

Its encoder provides:

```rust
Encoder<Vec<u8>>::local()
Encoder<Vec<u8>>::encode(messages)
```

The encoder writes the RRD stream header and appends `LogMsg` values. This is the strongest reusable piece for browser-side `Uint8Array` output.

### `crates/top/re_sdk`

The top-level Rust SDK is useful as a design reference, but it is probably too large to compile directly into the browser.

Relevant code:

```text
crates/top/re_sdk/src/binary_stream_sink.rs
crates/top/re_sdk/src/log_sink.rs
crates/top/re_sdk/src/recording_stream.rs
```

`BinaryStreamStorage::read()` shows the high-level byte path:

```rust
Encoder::encode(inner.drain(..).map(Ok))
```

However, `RecordingStream` uses `std::thread`, `crossbeam`, sink threads, and native-oriented lifecycle code. That makes the full `re_sdk` a poor WASM target. We should copy the pattern, not the full crate.

## Useful Code in Bridge Repositories

### `cpp-example-ros2-bridge`

This repo is useful for entity mapping and ROS-to-Rerun semantics. It logs:

```text
rerun::Scalar
rerun::Transform3D
rerun::Points3D
rerun::Pinhole
rerun::TextLog
```

It shows good patterns for:

```text
header stamp -> Rerun timeline
Pose/Odometry -> Transform3D
PointCloud2 -> Points3D
diagnostics/errors -> TextLog
```

It does not help with browser encoding because it uses the C++ SDK and ROS runtime.

### `rerun-ros`

This repo is currently a Rust ROS 2 bridge scaffold. It creates generic ROS subscriptions and parses config, but the inspected `src/main.rs` still leaves message processing as a placeholder:

```text
// Process message and pass it to rerun
```

It is not a ready source for the required encoder.

## Recommended Browser-Only Path

The least-complex browser-only implementation path is not to hand-write the RRD format in TypeScript.

Recommended path:

```text
TypeScript React app
  -> zenoh-ts subscription and existing TypeScript CDR normalization
  -> pass compact scene events into a local Rust/WASM module
  -> Rust/WASM module uses Rerun crates:
       re_sdk_types for archetypes/components
       re_chunk for Chunk construction
       re_log_types for LogMsg/StoreInfo
       re_log_encoding with encoder feature for RRD bytes
  -> return Uint8Array chunks to TypeScript
  -> LogChannel.send_rrd(bytes)
```

This keeps Zenoh and all Rerun encoding in the browser. It also avoids a Python sidecar, Rerun gRPC proxy, ROS bridge, Foxglove bridge, or server-side logger.

## Open Technical Questions

Before implementing the full app, run a focused WASM proof:

```text
Can a minimal crate depending on re_sdk_types + re_chunk + re_log_types + re_log_encoding compile for wasm32-unknown-unknown?
Can it encode one Points3D chunk into bytes accepted by @rerun-io/web-viewer@0.31.3 LogChannel.send_rrd?
Does each returned byte chunk need a complete RRD header, or can a long-lived Encoder instance stream append-only chunks into one open channel?
What exact StoreInfo/RecordingInfo message does the viewer require before accepting chunks?
Can static geometry and dynamic telemetry be encoded without pulling in full re_sdk threading/sink code?
```

## Updated Assessment

The browser-only path is still not available from the npm packages alone, but it is not a dead end.

The best next step is a `viz-rerun-wasm-encoder` prototype that vendors or depends on the Rerun Rust crates and exposes a small JavaScript API:

```ts
initializeRecording(applicationId: string): Uint8Array;
encodePoints3D(event: Points3DEvent): Uint8Array;
encodeLineStrips3D(event: LineStrips3DEvent): Uint8Array;
encodeBoxes3D(event: Boxes3DEvent): Uint8Array;
encodeTransform3D(event: Transform3DEvent): Uint8Array;
encodeScalar(event: ScalarEvent): Uint8Array;
encodeTextLog(event: TextLogEvent): Uint8Array;
```

If this proof works, the original implementation can proceed without violating the browser-only constraint.
