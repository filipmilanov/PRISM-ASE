# ROS 2 DV Stack (FR-01)

ROS 2 Kilted path-following stack with Docker Compose deployment. Uses `rmw_zenoh_cpp`, no DDS fallback.

## Services

| Service | Image | Description |
|---|---|---|
| `zenoh-remote-api` | `dv-stack/zenoh-remote-api:local` | Zenoh WebSocket bridge (`127.0.0.1:10000`) for external clients |
| `dv-path-follower` | `dv-stack/dv-path-follower:local` | Pure-pursuit longitudinal + lateral controller |

Both use host networking and connect to a shared Zenoh router (typically from the FSDS stack at `tcp/127.0.0.1:7447`).

## Quickstart

```bash
# Generate SROS2 keystore (first time only, or after policy changes)
./sros2/generate_keystore.sh

# Start the stack
docker compose up -d
```

Prerequisite: a running FSDS stack with bridge and control services (see `../simulator/README.md`).

SROS2 security is **enabled by default** on all ROS 2 nodes. Use the debug overrides below to disable it when needed.

## Compose Overrides

Apply with `docker compose -f docker-compose.yml -f compose/<override>.yml`:

| File | Description |
|---|---|
| `compose/dv-e2e-lap.override.yml` | One-lap auto-stop mode for E2E testing |
| `compose/dv-e2e-test.override.yml` | E2E test probe container (used by `run_fsds_e2e.sh`) |
| `compose/dv-nosecurity.override.yml` | Disable SROS2 on dv-path-follower (debug only) |
| `compose/dv-rogue-talker.override.yml` | Unauthorized ROS 2 node for SROS2 access-control verification |
| `compose/fsds-nosecurity.override.yml` | Disable SROS2 on FSDS services (debug only) |

## SROS2

Security is enabled by default via the base compose files. Each node runs in its own enclave with per-node certificates and access-control policies defined in `sros2/policies/dv_policy.xml`.

Regenerate the keystore:

```bash
./sros2/generate_keystore.sh
```

The governance file uses DDS domain ID `0` (the `ros2 security` CLI default), which is unused by `rmw_zenoh_cpp`.

## Protocol Contract

`contracts/protocol.json` maps ROS topic/service names to Zenoh key expressions and RIHS01 type hashes. Regenerate:

```bash
python3 scripts/generate_protocol_contract.py
```

## Test

```bash
pytest ros2_ws/src/dv_e2e_test/test/ -v
```

E2E tests require a running FSDS stack. Use `test/run_fsds_e2e.sh` to orchestrate the full cycle (build, SROS2 keystore, start FSDS, start dv-stack, run pytest, cleanup).

## Guardrail

`test/guardrail.sh` enforces two invariants in CI:
- Only whitelisted files under `simulator/` may be modified on this branch.
- `fs_msgs` definitions in `ros2-dv-stack/ros2_ws/src/fs_msgs` must be byte-identical to `simulator/fsds/third_party/.../fs_msgs`.

## Configuration

Key environment variables (set via `docker-compose.yml`):

| Variable | Default | Description |
|---|---|---|
| `ROS_DOMAIN_ID` | `42` | ROS domain ID |
| `ZENOH_ROUTER_HOST` | `localhost` | Zenoh router hostname |
| `DV_E2E_LAPS` | `1` | Number of laps before auto-stop (set via `dv-e2e-lap.override.yml`) |
