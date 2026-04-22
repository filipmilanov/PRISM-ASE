# Integration Tests

This directory contains the host-driven black-box pytest harness for the integration testbed. The host only orchestrates Docker Compose and checks outputs; all ROS-aware work runs inside the existing containers.

## Coverage

- `test_param_roundtrip_rclpy.py`: adapter service round trip via `ros2 service call` in `adapter-node`, then backend verification via `ros2 param get` in `mock-stack`
- `test_param_roundtrip_zenoh.py`: `zenoh-cli` subscribe and parameter-write round trip through `zenohd` and the adapter
- `test_velocity_effect.py`: verifies that raising `velocity_desired` changes observed `/carstate` speed
- `test_velocity_range_reject.py`: verifies that an out-of-range `velocity_desired` write is rejected and leaves observed speed unchanged

## Run

From `integration-testbed/`:

```sh
./run_stack.sh --target testbed --test
./run_stack.sh --secured --test
```

The default path is unsecured and uses `docker compose -f docker-compose.yml ...`. `--secured` uses the secured compose file set and generates `sros2/keystore/` on demand if it is missing.

If you need to bypass the wrapper, the known-good builder settings for this repo are:

```sh
COMPOSE_BAKE=false python3 -m pytest tests/
COMPOSE_BAKE=false PRISM_ENABLE_SROS2=1 python3 -m pytest tests/
```

Do not set `DOCKER_BUILDKIT=0`; this testbed uses compose `additional_contexts`, which require BuildKit.

The first run is slower because the fixture may:

- create `.env` from `.env.example` if it is absent
- build all Docker images
- generate the SROS2 keystore for secured runs

## Debugging

Useful commands from `integration-testbed/`:

```sh
docker compose logs --no-color adapter-node
docker compose logs --no-color mock-stack
docker compose logs --no-color zenohd
docker compose exec zenoh-cli /usr/local/bin/zenoh-cli get-param lookahead
./run_stack.sh --stop-only
```

When `PRISM_ENABLE_SROS2=1` is set, use `docker compose ...`. For the unsecured path, match the fixture and use `docker compose -f docker-compose.yml ...`.

## Adding Tests

Reuse the subprocess helpers in `conftest.py` instead of shelling out ad hoc. Keep tests black-box: no host-side `rclpy`, no generated ROS Python imports, and no direct parsing of workspace internals beyond the command outputs needed for assertions.
