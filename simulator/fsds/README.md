# FSDS

Formula Student Driverless Simulator 2.2.0, Dockerized integration and packaging layer targeting ROS 2 Kilted and `rmw_zenoh_cpp` (Zenoh). The Unreal Engine 4.27 simulator, AirSim, ROS 2 bridge, simulation control services, and a CLI are packaged as reproducible containers.

## Services

| Service | Description |
|---|---|
| `fsds-simulator` | UE 4.27 runtime with AirSim. Requires NVIDIA GPU, or headless mode for CPU-only. |
| `fsds-bridge` | ROS 2 Kilted bridge (`fsds_ros2_bridge`) using `rmw_zenoh_cpp`. Connects to simulator via RPC on port 41451. |
| `fsds-control` | ROS 2 simulation control node (`sim_control`). Exposes services for pause, resume, reset, and track loading. |
| `zenoh-router` | Explicit Zenoh router endpoint on `7447/tcp`. |
| `fsds-monitor` | Web dashboard for real-time topic visualization (profile: `monitor`). See [`../fsds-monitor/README.md`](../fsds-monitor/README.md). |
| `fsds-gamepad-controller` | Joystick-to-control bridge for hand-driving (profile: `gamepad`). See [`../fsds-gamepad-controller/README.md`](../fsds-gamepad-controller/README.md). |
| `autonomy-test-client` | E2E test probe container. |

## Build

```bash
./scripts/bootstrap.sh
./scripts/fetch_fsds_assets.sh
./scripts/build_ros_workspace.sh
./scripts/build_simulator.sh
./scripts/build_images.sh
```

`bootstrap.sh` accepts CPU-only hosts for headless/no-GPU operation and skips
NVIDIA checks when `nvidia-smi` is unavailable. Set `FSDS_REQUIRE_GPU=1` to make
missing `nvidia-smi` or a broken Docker NVIDIA runtime fail the bootstrap.

The top-level `../run-fsds.sh` wraps these as `build-simulator`, `build-images`, and `rebuild-all`.

## Run

```bash
# From the simulator/ directory
./run-fsds.sh up                    # default (headless)
./run-fsds.sh up --profile headless # headless with headless settings
./run-fsds.sh up --profile x11      # host X11/XWayland window
./run-fsds.sh up --build            # force image rebuilds before start
./run-fsds.sh pause                 # pause the simulation
./run-fsds.sh resume                # resume
./run-fsds.sh restart               # reset vehicle to start
./run-fsds.sh load-track track.json # load a cone track from JSON
./run-fsds.sh load-random-track --length 350 --width 5 --seed 0 # generate and load a random track
./run-fsds.sh status                # show simulation status
./run-fsds.sh down                  # stop and remove (with volume cleanup)
```

The wrapper delegates to `fsds-cli` when available, falling back to raw `docker compose`. No ROS 2 installation is needed on the host.

## Simulation Control

The `sim_control` ROS 2 package provides services under the `/fsds/prism/` namespace:

| Service | Request | Description |
|---|---|---|
| `pause_simulation` | `pause: bool` | Pause (`true`) or resume (`false`) the simulation clock |
| `reset_simulation` | _(empty)_ | Reset vehicle to starting position and re-enable API control |
| `load_track` | `track_json: string` | Load cone track definition (see `../schemas/track.schema.json`) |
| `load_random_track` | `length: float32, width: float32, seed: uint32` | Generate, load, and publish a random track |

A status topic is published at `/fsds/prism/status` (1 Hz) with JSON: `{"connected": bool, "paused": bool}`.

Track coordinates follow ROS REP 103 ENU map-frame meters. See `../schemas/track.schema.json` for the full format and the `sim_control` package for validation details.

## Headless Mode (No GPU)

```bash
./run-fsds.sh up --profile headless
```

Uses `ViewMode: NoDisplay` from the headless settings profile. Add `--no-gpu` for CPU-only.

## X11/XWayland Mode

```bash
xhost +SI:localuser:$(id -un)
./run-fsds.sh up --profile x11
```

Requires NVIDIA GPU, Docker NVIDIA runtime, `DISPLAY`, and readable Xauthority credentials.
Set `FSDS_XAUTHORITY=/path/to/.Xauthority` if your Xauthority file is not at the default location.

## Test

```bash
# Unit tests (no Docker needed)
python3 -m pytest tests/unit/ -v

# CLI tests
python3 -m pytest ../fsds-cli/tests/ -v

# Smoke tests (requires running stack)
./scripts/test_smoke.sh
./scripts/test_zenoh_local.sh
```
