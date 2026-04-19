# PRISM Integration Testbed Scaffold

Dockerized scaffold for the PRISM integration testbed. This branch provides the base ROS 2 images, a custom Zenoh router image with `zenoh-plugin-remote-api`, the initial Compose topology, and shared protocol constants that are safe to define before the Zenoh protocol pins land.

## Prerequisites

- Ubuntu 24.04 LTS on x86_64
- Docker Engine with Compose v2
- Python 3 on the host for later host-driven test branches

## Quickstart

```sh
cp .env.example .env
docker compose build
docker compose up -d
docker compose down -v
```

First `docker compose build` is slow because the `zenohd` image compiles `zenoh-bridge-remote-api` from pinned sources.

## Current Scope

- custom Docker images for `ros2-base`, `mock-stack`, `adapter-node`, and `zenohd`
- Compose wiring for `zenohd`, `mock-stack`, and `adapter-node`
- Zenoh router configuration, session configuration, and provisional ACL scaffolding
- `contracts/protocol.json` with the pinned Zenoh topic/service key expressions and request/reply framing metadata used by the CLI and tests

## Components

| Path | Role |
|---|---|
| [`docker/`](docker/README.md) | Image layering: `ros2-base` plus per-service extensions |
| [`zenoh/`](zenoh/) | `zenohd` router config and ACL rules |
| [`contracts/protocol.json`](contracts/protocol.json) | Language-neutral protocol constants shared by Python and TypeScript runtimes |
| [`docs/`](docs/) | Decision records carried by this branch (`spike-decision.md` today; protocol pins later) |

## Troubleshooting

- **`zenohd` never becomes healthy.** The healthcheck probes TCP 7447 and WS 10000. If the image failed to compile, `docker compose build zenohd` surfaces the Cargo error. Bare-metal Rust builds are not required because the build happens inside the image.
- **`rmw_zenoh_cpp` not selected.** `docker compose run --rm adapter-node ros2 doctor`
  must report `middleware name : rmw_zenoh_cpp`. If not, the `ros2-base`
  image build is stale — rebuild with `docker compose build ros2-base`.
- **Adapter cannot reach the router.** `ZENOH_SESSION_CONFIG_URI` points at `zenoh/session-config.json5`, which lists `tcp/zenohd:7447` as the only endpoint. Host networking and multicast scouting are off by design.

All container ports are compose-internal. To publish any for external tooling, add `ports:` to the relevant service in a local override file rather than editing `docker-compose.yml`.
