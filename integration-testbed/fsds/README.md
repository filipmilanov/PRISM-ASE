# FSDS

FSDS is a Dockerized integration and packaging layer for Formula Student Driverless Simulator 2.2.0, targeting ROS 2 Kilted and `rmw_zenoh_cpp` (Zenoh). An NVIDIA GPU and the NVIDIA Container Toolkit are prerequisites. This repository packages the Unreal Engine 4.27 simulator checkout, AirSim, Pixel Streaming, and the runtime pieces needed to run them reproducibly in containers:

- `fsds-simulator`: UE 4.27 simulator runtime, AirSim integration, and Pixel Streaming source.
- `fsds-bridge`: ROS 2 Kilted bridge container using `rmw_zenoh_cpp` only.
- `zenoh-router`: explicit router endpoint on `7447/tcp`.
- `pixelstream-signalling`: pinned Epic Pixel Streaming Infrastructure with the UE 4.27 browser compatibility patch.
- `coturn`: TURN relay for authenticated/default and CI profiles.

The project packages the simulator, bridge, browser client, and control stack
as one unit. UE 4.27 stays on the simulator side, ROS Kilted stays on the
bridge side, host networking is the default, and DDS fallback is not
supported.

If you want to drive the simulator manually, use the sibling
`fsds-gamepad-controller` package.

## Screenshots

The first screenshot shows the local Pixel Streaming landing page in Chrome at
`127.0.0.1:8080` before the stream starts. The second screenshot shows the
3D simulator running through Pixel Streaming.

![FSDS browser start screen](fsds-1.png)

![FSDS 3D simulation via Pixel Streaming](fsds-2.png)

## Build

```bash
./scripts/bootstrap.sh
./scripts/fetch_fsds_assets.sh
./scripts/build_ros_workspace.sh
./scripts/build_simulator.sh
./scripts/build_images.sh
```

`build_simulator.sh` will fetch the pinned FSDS assets automatically when needed.

## Run

```bash
./scripts/up.sh
./scripts/up_headless.sh
./scripts/up_ci.sh
./scripts/up_ci.sh --bridge-network
./scripts/up_manual.sh
```

## Smoke

```bash
./scripts/test_smoke.sh
./scripts/test_e2e.sh
```

## Stop

```bash
./scripts/down.sh
```

`down.sh` preserves named volumes so ccache and Unreal derived data survive restarts.

## Browser Access

Use `http://127.0.0.1:${CIRRUS_HTTP_PORT:-8080}/` for the Pixel Streaming client.

The official Epic frontend handles the UE 4.27 compatibility path automatically.

Unauthenticated runs must bind to `127.0.0.1`. Public binds require basic-auth credentials.

## Troubleshooting

- `FSDS_FAILED: reason=no_gpu`: verify `nvidia-smi`, NVIDIA Container Toolkit, and `docker run --gpus all`.
- `FSDS_FAILED: reason=missing_settings`: verify `FSDS_SETTINGS_PATH` and the `/config` mount.
- `FSDS_FAILED: reason=missing_simulator_binary`: build the simulator or set `FSDS_SIMULATOR_BIN`.
- Pixel Streaming connects and drops immediately: use the official Epic frontend at the root URL, not a health endpoint.
- `RMW_IMPLEMENTATION must be rmw_zenoh_cpp`: clear DDS variables and use the provided scripts.
- `public_bind_without_auth`: do not bind Pixel Streaming to `0.0.0.0` unless credentials are configured.
