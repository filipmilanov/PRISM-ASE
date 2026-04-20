# PRISM Integration Testbed Scaffold

Dockerized scaffold for the PRISM integration testbed. It provides the base ROS 2 images, a custom Zenoh router image with `zenoh-plugin-remote-api`, the ROS 2 adapter and mock stack, and the SROS2 keystore/policy wiring for secured runs.

## Prerequisites

- Ubuntu 24.04 LTS on x86_64
- Docker Engine with Compose v2
- Python 3 and `pytest` on the host for host-driven test execution

## Quickstart

```sh
cp .env.example .env
./sros2/generate_keystore.sh
docker compose build
docker compose up -d
# unsecured debug path: docker compose -f docker-compose.yml up -d
docker compose down -v
```

First `docker compose build` is slow because the `zenohd` image compiles `zenoh-bridge-remote-api` from pinned sources.

## Local Browser Runner

For the browser-based Zenoh validation path, use [`run_viz_web.sh`](run_viz_web.sh):

```sh
./run_viz_web.sh
```

The script:

- rebuilds the required images in dependency order
- tears down any old Compose state first
- starts `zenohd`, `mock-stack`, `adapter-node`, and `viz-web`
- waits for the stack to become healthy
- prints the local browser URL for `viz-web`

Useful modes:

```sh
./run_viz_web.sh --start-only
./run_viz_web.sh --stop-only
./run_viz_web.sh --help
```

- `--start-only` skips teardown and rebuild, then starts the existing stack
- `--stop-only` stops and removes the Compose stack, then exits

For local browser access, the stack publishes:

- `http://localhost:8080` for `viz-web`
- `ws://127.0.0.1:10000` for the Zenoh WebSocket endpoint

![viz-web browser UI](viz-web.png)

## Current Scope

- custom Docker images for `ros2-base`, `mock-stack`, `adapter-node`, `zenohd`, and `viz-web`
- Compose wiring for `zenohd`, `mock-stack`, `adapter-node`, and `viz-web`
- ROS 2 workspace packages `prism_msgs`, `prism_mock_stack`, and `prism_adapter_node`, with a synthetic stand-in for `/pure_pursuit_controller` running in `mock-stack`
- Zenoh router configuration, session configuration, and provisional ACL scaffolding
- `contracts/protocol.json` with the pinned Zenoh topic/service key expressions and request/reply framing metadata used by the CLI and tests
- `viz-web/` browser viewer served by Compose; the page connects directly to the Zenoh remote API over WebSocket and can call adapter services from the browser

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

## Troubleshooting

- **`zenohd` never becomes healthy.** The healthcheck probes TCP 7447 and WS 10000. If the image failed to compile, `docker compose build zenohd` surfaces the Cargo error. Bare-metal Rust builds are not required because the build happens inside the image.
- **Keystore missing for secured runs.** `docker compose up` loads `docker-compose.override.yml`, which expects `sros2/keystore/` to exist. Regenerate it with `./sros2/generate_keystore.sh`.
- **`rmw_zenoh_cpp` not selected.** `docker compose run --rm adapter-node ros2 doctor`
  must report `middleware name : rmw_zenoh_cpp`. If not, the `ros2-base`
  image build is stale — rebuild with `docker compose build ros2-base`.
- **Adapter cannot reach the router.** `ZENOH_SESSION_CONFIG_URI` points at `zenoh/session-config.json5`, which lists `tcp/zenohd:7447` as the only endpoint. Host networking and multicast scouting are off by design.

For local browser testing, Compose publishes `viz-web` on `127.0.0.1:8080` and the Zenoh WebSocket on `127.0.0.1:10000`. Other ports remain compose-internal unless you add local overrides.
