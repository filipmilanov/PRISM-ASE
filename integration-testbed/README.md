# PRISM Integration Testbed Scaffold

Dockerized scaffold for the PRISM integration testbed. It provides the base ROS 2 images, a custom Zenoh router image with `zenoh-plugin-remote-api`, the ROS 2 adapter and mock stack, and the SROS2 keystore/policy wiring for secured runs.

## Prerequisites

- Ubuntu 24.04 LTS on x86_64
- Docker Engine with Compose v2
- Python 3 and `pytest` on the host for host-driven test execution

## Quickstart

```sh
cp .env.example .env
./run_stack.sh --target all
./run_stack.sh --stop-only
```

First build is slow because the `zenohd` image compiles `zenoh-bridge-remote-api` from pinned sources.

## Runner Script

[`run_stack.sh`](run_stack.sh) is the canonical entry point for local builds, stack startup, and the host-driven integration test path. It wraps the known-good compose builder settings for this repo:

- `COMPOSE_BAKE=false`
- `DOCKER_BUILDKIT=1`

That combination matters because `mock-stack`, `adapter-node`, and `zenoh-cli` use compose `additional_contexts`, which require BuildKit, while the Bake path is currently unreliable in this project environment.

Useful invocations:

```sh
./run_stack.sh                          # browser-focused stack: zenohd + mock-stack + adapter-node + viz-web
./run_stack.sh --target all             # browser stack plus zenoh-cli
./run_stack.sh --target rerun           # Rerun viewer stack on port 8081
./run_stack.sh --target testbed --test  # rebuild, start, and run pytest in unsecured mode
./run_stack.sh --secured --test         # rebuild, start, and run pytest in secured mode
./run_stack.sh --start-only --target browser
./run_stack.sh --build-only --target all
./run_stack.sh --stop-only
```

`run_viz_web.sh` remains as a thin compatibility wrapper around `./run_stack.sh --target browser`.

## Current Scope

![C2 container topology](docs/diagrams/c2_containers.svg)

The diagram shows the tested Topology B path across `mock-stack`, `adapter-node`, custom `zenohd`, `viz-web`, the browser session, and `zenoh-cli`.

- custom Docker images for `ros2-base`, `mock-stack`, `adapter-node`, `zenohd`, and `viz-web`
- Compose wiring for `zenohd`, `mock-stack`, `adapter-node`, `viz-web`, and `viz-rerun`
- ROS 2 workspace packages `prism_msgs`, `prism_mock_stack`, and `prism_adapter_node`, with a synthetic stand-in for `/pure_pursuit_controller` running in `mock-stack`
- Zenoh router configuration, session configuration, and provisional ACL scaffolding
- `contracts/protocol.json` with the pinned Zenoh topic/service key expressions and request/reply framing metadata used by the CLI and tests
- `viz-web/` browser viewer served by Compose; the page connects directly to the Zenoh remote API over WebSocket and can call adapter services from the browser
- `viz-rerun/` browser viewer served by Compose; the page connects directly to Zenoh, normalizes the same live topics, embeds the Rerun WebViewer, and keeps Rerun encoding isolated behind a browser-only sink boundary

## Local Browser Runner

For the browser-based Zenoh validation path, use [`run_stack.sh`](run_stack.sh):

```sh
./run_stack.sh --target browser
```

The script:

- rebuilds the required images in dependency order
- tears down any old Compose state first
- starts `zenohd`, `mock-stack`, `adapter-node`, and `viz-web`
- waits for the stack to become healthy
- prints the local browser URL for `viz-web`

Useful modes:

```sh
./run_stack.sh --target browser --start-only
./run_stack.sh --target browser --stop-only
./run_stack.sh --help
```

- `--start-only` skips teardown and rebuild, then starts the existing stack
- `--stop-only` stops and removes the Compose stack, then exits

For local browser access, the stack publishes:

- `http://localhost:8080` for `viz-web`
- `http://localhost:8081` for `viz-rerun`
- `ws://127.0.0.1:10000` for the Zenoh WebSocket endpoint

## Rerun Browser Viewer

`viz-rerun` is the embedded Rerun visualization path:

```sh
./run_stack.sh --target rerun
```

It subscribes in the browser through `zenoh-ts`, decodes the existing CDR topic payloads, and emits renderer-neutral scene events for cones, the global path centerline, and car telemetry. Rerun-specific mapping is isolated under `viz-rerun/src/rerun`.

The Rerun viewer is available at:

```text
http://localhost:8081/?zenoh=ws://127.0.0.1:10000
```

Trace logging:

```text
http://localhost:8081/?zenoh=ws://127.0.0.1:10000&trace=1
```

The selected architecture keeps Zenoh as the upstream live transport. No Rerun sidecar, ingest service, ROS bridge, Foxglove bridge, or local Rerun proxy is used. The current Rerun npm package can receive RRD/table byte chunks through `WebViewer.open_channel`, but it does not provide a browser-side archetype encoder; this is documented in `viz-rerun/docs/browser-rerun-encoding-spike.md`. The app therefore exposes the Rerun boundary and fails that encoder path loudly until the planned Rust/WASM browser encoder is validated.

![viz-web browser UI](viz-web.png)

## Components

| Path | Role |
|---|---|
| [`docker/`](docker/README.md) | Image layering: `ros2-base` plus per-service extensions |
| [`zenoh/`](zenoh/) | `zenohd` router config and ACL rules |
| [`contracts/protocol.json`](contracts/protocol.json) | Language-neutral protocol constants shared by Python and TypeScript runtimes |
| [`docs/`](docs/) | Technical decision records and protocol reference material for the testbed |
| [`sros2/`](sros2/README.md) | Docker-driven keystore generation and the SROS2 policy allow-list for the ROS containers |
| [`ros2_ws/src/prism_mock_stack/`](ros2_ws/src/prism_mock_stack/README.md) | Synthetic ROS 2 publisher and track-driven stand-in for the `/pure_pursuit_controller` backend |
| [`ros2_ws/src/prism_adapter_node/`](ros2_ws/src/prism_adapter_node/README.md) | Adapter-facing ROS 2 parameter services with descriptor-backed request validation |
| [`ros2_ws/src/prism_msgs/`](ros2_ws/src/prism_msgs/README.md) | Local ROS 2 message contracts for the testbed |
| [`viz-web/`](viz-web/README.md) | Browser viewer served by Compose, with in-browser Zenoh subscriptions, adapter service calls, and D3 rendering |
| [`viz-rerun/`](viz-rerun/README.md) | Embedded Rerun viewer shell with in-browser Zenoh subscriptions and isolated browser-only Rerun encoding boundary |

## Troubleshooting

- **`zenohd` never becomes healthy.** The healthcheck probes TCP 7447 and WS 10000. If the image failed to compile, `docker compose build zenohd` surfaces the Cargo error. Bare-metal Rust builds are not required because the build happens inside the image.
- **Keystore missing for secured runs.** `docker compose up` loads `docker-compose.override.yml`, which expects `sros2/keystore/` to exist. Regenerate it with `./sros2/generate_keystore.sh`.
- **`rmw_zenoh_cpp` not selected.** `docker compose run --rm adapter-node ros2 doctor`
  must report `middleware name : rmw_zenoh_cpp`. If not, the `ros2-base`
  image build is stale — rebuild with `docker compose build ros2-base`.
- **Adapter cannot reach the router.** `ZENOH_SESSION_CONFIG_URI` points at `zenoh/session-config.json5`, which lists `tcp/zenohd:7447` as the only endpoint. Host networking and multicast scouting are off by design.
- **Compose build behavior differs by builder.** Use `run_stack.sh`, or set `COMPOSE_BAKE=false` and keep BuildKit enabled. `DOCKER_BUILDKIT=0` is not supported here because the compose file uses `additional_contexts`.

For local browser testing, Compose publishes `viz-web` on `127.0.0.1:8080`, `viz-rerun` on `127.0.0.1:8081`, and the Zenoh WebSocket on `127.0.0.1:10000`. Other ports remain compose-internal unless you add local overrides.
