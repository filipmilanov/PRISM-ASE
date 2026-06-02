# FSDS CLI

Command-line interface for managing the FSDS simulator stack and controlling the running simulation. Communicates with containers via `docker exec`, no ROS 2 installation needed on the host.

## Install

```bash
pip install -e .   # from this directory
```

Requires Python 3.10+ and `click`.

## Usage

```bash
fsds-cli [--profile default|headless|x11|bridge|gamepad|monitor] COMMAND [ARGS]
```

The `--profile` flag selects the Docker Compose profile. See [Profiles](../README.md#profiles) in the simulator README.

Environment variables:

| Variable | Default | Description |
|---|---|---|
| `FSDS_COMPOSE_DIR` | _source checkout only_ | Path to the `fsds/compose/` directory; required for non-checkout installs |
| `FSDS_PRISM_NAMESPACE` | `fsds/prism` | ROS 2 namespace for the control services |

Global options:

| Option | Description |
|---|---|
| `--no-gpu` | Disable GPU support (headless profile only). Sets `FSDS_HEADLESS_NOGPU=1`. |

## Commands

### Lifecycle

```bash
fsds-cli up                  # Start the stack; builds only missing images
fsds-cli up --build          # Force image rebuilds before starting
fsds-cli up --no-build       # Start without checking/building images
fsds-cli down                # Stop the stack and remove compose volumes
fsds-cli build-images        # Build Docker images
fsds-cli build-simulator     # Build packaged Unreal/FSDS simulator artifact
fsds-cli rebuild-all         # Build simulator artifact, then Docker images
fsds-cli ps                  # Show running containers
```

`build` is intentionally rejected; use `build-simulator`, `build-images`, or `rebuild-all`.

### Simulation Control

```bash
fsds-cli pause               # Pause the simulation clock
fsds-cli resume              # Resume a paused simulation
fsds-cli restart             # Reset vehicle to starting position
fsds-cli status              # Show connection state (connected/paused)
fsds-cli load-track FILE     # Load a cone track from a JSON file
fsds-cli load-random-track --length 350 --width 5 --seed SEED # Generate and load a random track
```

Track format follows `../schemas/track.schema.json`. Validation is performed by both the CLI and the `sim_control` ROS 2 node.

## Test

```bash
python3 -m pytest tests/ -v
```
