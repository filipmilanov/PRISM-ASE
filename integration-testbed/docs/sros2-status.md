# SROS2 Compatibility Status

Date: 2026-04-19

## Result

The secured compatibility check passed on the pinned integration-testbed stack.

## Verified Behavior

- `docker compose up -d --wait` with `docker-compose.override.yml` enabled started `mock-stack`, `adapter-node`, and `zenoh-cli` successfully under SROS2 enforcement.
- `adapter-node` logged first observed samples on:
  - `/cones`
  - `/carstate`
  - `/paths/global_path`
- A secured parameter write through `/prism/adapter/set_parameters` succeeded for `lookahead = 1.8`.
- A secured backend read through `/pure_pursuit_controller/get_parameters` returned `double_value = 1.8`.
- A rogue ROS node started with enclave `/rogue_talker` and the shared keystore was rejected during `rclpy.init()` because `/sros2/keystore/enclaves/rogue_talker` does not exist.

## Reproduction

Run from `integration-testbed/`:

```sh
./scripts/sros2_compatibility_gate.sh
```

The compatibility gate regenerates the keystore, rebuilds the images, starts the secured compose stack, verifies the adapter topic subscriptions via logs, performs the parameter round trip, and checks that an unprovisioned enclave cannot join the secured ROS graph.
