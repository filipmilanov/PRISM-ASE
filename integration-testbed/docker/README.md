# Docker image layering

## DAG

```
ros:kilted-ros-base (upstream)
        │
        ▼
   ros2-base  ──┬──►  adapter-node
                │
                └──►  mock-stack

rust:1.93-bookworm (upstream, builder only)
        │
        ▼
   zenohd  (runtime: debian:bookworm-slim)

denoland/deno:debian (upstream)
        │
        ▼
   zenoh-cli
```

## Images

| Image | Base | Added layers | Compose service |
|---|---|---|---|
| `integration-testbed-ros2-base` | `ros:kilted-ros-base` | `rmw_zenoh_cpp`, `rosidl_generator_py`, `sros2`, `colcon` | `ros2-base` (build-only) |
| `integration-testbed-mock-stack` | `ros2-base` | `python3-numpy`, `python3-scipy`, `ros2_ws/` build of `prism_msgs` and `prism_mock_stack` | `mock-stack` |
| `integration-testbed-adapter-node` | `ros2-base` | `ros2_ws/` build of `prism_msgs` and `prism_adapter_node`, plus the adapter health probe | `adapter-node` |
| `integration-testbed-zenohd` | `debian:bookworm-slim` | `zenoh-bridge-remote-api` compiled from pinned `eclipse-zenoh/zenoh-ts` sources | `zenohd` |
| `integration-testbed-zenoh-cli` | `debian:bookworm-slim` | compiled `zenoh-cli` binary produced from the `denoland/deno:debian` builder stage | `zenoh-cli` |

The three ROS images share the `ros2-base` builder stage via compose `additional_contexts: ros2-base: "service:ros2-base"`. That requires BuildKit-enabled compose builds. In this repo, the known-good combination is `COMPOSE_BAKE=false` with `DOCKER_BUILDKIT=1`, because the classic builder does not support `additional_contexts` and the Bake path is currently unreliable in this project environment.

`mock-stack`, `adapter-node`, and `zenoh-cli` also consume the repository root as a named BuildKit context so they can copy the workspace files they need into the image during build time.

## Build

```sh
COMPOSE_BAKE=false docker compose build           # all images
COMPOSE_BAKE=false docker compose build zenohd    # single image
```

Cold `zenohd` builds are slow because Cargo downloads the full `eclipse-zenoh/zenoh-ts` dependency tree and compiles in release mode. Subsequent builds reuse the BuildKit layer cache.

## Platform

Images target `ubuntu:24.04` / `ros:kilted` / `debian:bookworm-slim` for `linux/amd64`.
