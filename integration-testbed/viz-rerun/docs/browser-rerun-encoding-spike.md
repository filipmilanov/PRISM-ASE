# Browser Rerun Encoding Spike

## Scope

This spike validates whether `viz-rerun` can keep the complete live data path in the browser:

```text
zenoh-ts -> CDR decode -> normalized scene events -> browser Rerun bytes -> WebViewer.open_channel
```

No Rerun logger service, Python sidecar, local Rerun gRPC proxy, ROS bridge, or Foxglove bridge is used or proposed here.

Follow-up note: this document only inspected the published JavaScript/npm packages. A later Rerun organization source-code survey found a plausible browser-only Rust/WASM encoder path using lower-level Rerun crates. See [`rerun-org-browser-encoder-survey.md`](rerun-org-browser-encoder-survey.md).

## Packages Inspected

Package metadata was queried from npm on 2026-04-24 and the published tarballs were inspected locally with `npm pack`.

| Package | Version | Result |
| --- | --- | --- |
| `@rerun-io/web-viewer` | `0.31.3` | Embeds the Rerun viewer and exposes `WebViewer.open_channel`. |
| `@rerun-io/web-viewer-react` | `0.31.3` | React wrapper around `@rerun-io/web-viewer`; it accepts `rrd` URLs but does not expose channel ownership. |
| `@eclipse-zenoh/zenoh-ts` | `1.9.0` | Suitable for the existing browser Zenoh upstream transport. |
| `@foxglove/rosmsg` | `5.0.5` | Candidate schema helper package. |
| `@foxglove/rosmsg2-serialization` | `3.0.3` | Candidate CDR serialization package. |

The inspected `@rerun-io/web-viewer@0.31.3` tarball contains:

```text
package/index.js
package/index.ts
package/index.d.ts
package/re_viewer.js
package/re_viewer.d.ts
package/re_viewer_bg.wasm
package/re_viewer_bg.wasm.d.ts
package/package.json
package/README.md
```

The inspected `@rerun-io/web-viewer-react@0.31.3` tarball contains:

```text
package/index.js
package/index.d.ts
package/types.d.ts
package/package.json
```

## Verified Viewer APIs

`@rerun-io/web-viewer@0.31.3` exports `WebViewer` and `LogChannel` from `index.d.ts`.

`WebViewer.start` is available:

```ts
start(rrd: string | string[] | null, parent: HTMLElement | null, options: WebViewerOptions | null): Promise<void>;
```

`WebViewer.open_channel` is available:

```ts
open_channel(channel_name?: string): LogChannel;
```

`LogChannel` accepts byte chunks only:

```ts
send_rrd(rrd_bytes: Uint8Array): void;
send_table(table_bytes: Uint8Array): void;
```

The corresponding bundled call path in `index.ts` forwards those byte arrays into the viewer WASM handle:

```text
WebViewer.open_channel
  -> this.#handle.open_channel(id, channel_name)
  -> LogChannel(on_send, on_send_table, on_close, get_state)
  -> this.#handle.send_rrd_to_channel(id, data)
  -> this.#handle.send_table_to_channel(id, data)
```

The generated WASM declarations confirm receiver-side functions only:

```text
webhandle_open_channel
webhandle_send_rrd_to_channel
webhandle_send_table_to_channel
```

## Encoder/API Findings

No documented browser-side Rerun logging package was found in the inspected Rerun npm packages.

The package exports are limited to:

```json
{
  ".": {
    "types": "./index.d.ts",
    "import": "./index.js"
  },
  "./re_viewer.js": {
    "types": "./re_viewer.d.ts",
    "import": "./re_viewer.js"
  },
  "./inlined.js": {
    "types": "./inlined.d.ts",
    "import": "./inlined.js"
  }
}
```

The published package does not include JavaScript or TypeScript APIs for constructing Rerun archetypes such as:

```text
Points3D
LineStrips3D
Boxes3D
Transform3D
Scalar
TextLog
```

The published package also does not include an API for encoding those archetypes into RRD byte chunks or Rerun table byte chunks. Searches through the inspected package contents found receiver-side names such as `send_rrd`, `send_table`, and `open_channel`, but no producer-side schema builders, archetype constructors, RRD writers, table writers, or Arrow/Rerun schema helpers.

`@rerun-io/web-viewer-react@0.31.3` wraps viewer lifecycle for URL-based data sources. Its props require:

```ts
rrd: string | string[];
```

It does not expose `WebViewer.open_channel`, `LogChannel`, or any byte encoder API.

## Minimal Encoder Feasibility

Implementing a minimal in-browser encoder was evaluated against the feature requirements:

```text
Points3D, LineStrips3D, Boxes3D, Transform3D, Scalars, TextLog
```

That encoder would need to produce Rerun-compatible RRD chunks or Rerun table chunks accepted by `LogChannel.send_rrd` or `LogChannel.send_table`.

The inspected package does not ship the required schema metadata or writer helpers. Recreating the RRD/table encoding from scratch would require relying on Rerun internal data model details outside the package API and would not be safely verifiable from the installed package contents alone.

## Decision

Decision D for npm-only implementation: blocked; no browser-only JavaScript package encoder path could be validated.

The Rerun web viewer can be embedded in a React/Vite application and `WebViewer.open_channel` can receive bytes, but the installed npm packages provide no supported browser-side path to turn normalized Zenoh topic data into those bytes.

Per the implementation plan, a package-only implementation must stop here rather than silently adding a backend, Python sidecar, local Rerun gRPC proxy, ROS bridge, Foxglove bridge, or server-side Rerun logging service.

## Consequence

The remaining implementation phases are blocked until one of these becomes available:

```text
1. A documented Rerun JavaScript/browser logging SDK that can encode the required archetypes.
2. A pinned and tested Rerun package internal encoder API.
3. A separately validated browser-side RRD/table encoder specification for the required archetypes.
```

Until then, the existing Zenoh browser integration can remain the upstream live data path, but live Rerun visualization cannot be completed under the browser-only constraint.
