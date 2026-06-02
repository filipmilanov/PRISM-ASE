# Simulator

Dockerized FSDS 2.2.0 simulator stack with ROS 2 control services, CLI tooling, and optional headless operation.

## Components

| Directory | Description |
|---|---|
| [`fsds/`](fsds/README.md) | UE 4.27 simulator runtime, ROS 2 bridge, simulation control services, Zenoh router |
| [`fsds-cli/`](fsds-cli/README.md) | Python CLI for stack lifecycle and runtime simulation control |
| [`fsds-gamepad-controller/`](fsds-gamepad-controller/README.md) | Python ROS 2 joystick-to-control bridge |
| [`fsds-monitor/`](fsds-monitor/README.md) | Web dashboard for real-time topic visualization |
| [`track-generator/`](track-generator/README.md) | Random cone-layout track generator, validator, and renderer |

## Quickstart

```bash
# Build and start (default: headless)
./run-fsds.sh up

# Headless with headless settings (no GPU needed)
./run-fsds.sh up --profile headless

# Control the running simulation
./run-fsds.sh pause
./run-fsds.sh resume
./run-fsds.sh restart
./run-fsds.sh load-track my_track.json
./run-fsds.sh load-random-track --length 350 --width 5 --seed 0
./run-fsds.sh status

# Stop
./run-fsds.sh down
```

`run-fsds.sh` delegates to `fsds-cli` when available, falling back to raw `docker compose` for lifecycle commands. Run `./run-fsds.sh --help` for all commands.

### Profiles

| Profile | Description |
|---|---|
| `default` | Headless via `-nullrhi`. Full sensors + cameras, `ViewMode: SpringArmChase`. RPC on port 41451. |
| `headless` | Headless via `ViewMode: NoDisplay`. Stripped sensors, no cameras. Add `--no-gpu` for CPU-only. |
| `x11` | GPU rendering on the host X11/XWayland display. Requires DISPLAY and Xauthority access. |
| `bridge` | Bridge networking with published ports. Cannot be combined with other profiles. |
| `gamepad` | Gamepad control overlay for hand-driving the simulator. |
| `monitor` | Web monitor overlay at http://localhost:8088. |
