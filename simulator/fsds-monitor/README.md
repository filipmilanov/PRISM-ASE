# FSDS Monitor

Browser-based dashboard for real-time FSDS ROS 2 monitoring. Pure TypeScript frontend that connects directly to the Zenoh mesh via WebSocket, no Python backend needed.

## Architecture

The browser connects to a Zenoh router via WebSocket (`@eclipse-zenoh/zenoh-ts`) and uses Foxglove's CDR serialization (`@foxglove/rosmsg2-serialization`) to talk directly to ROS 2 nodes:

- **Topic monitoring**: subscribes to `/fsds/control_command`, `/clock`, `/fsds/testing_only/odom`, `/fsds/prism/testing_only/extra_info`, `/fsds/prism/status` via Zenoh pub-sub
- **Parameter tuning**: reads and writes dv_path_follower parameters via `rcl_interfaces/srv/GetParameters` / `SetParameters` over Zenoh query
- **Parameter events**: subscribes to `/parameter_events` for live updates when parameters change externally
- **Simulation control**: calls sim_control services (pause, reset, load track, load random track) over Zenoh query

## Quickstart

```bash
./run-fsds.sh --profile monitor up
```

The browser UI is served at http://localhost:8088.

## Prerequisites

The monitor requires a Zenoh router with WebSocket support. When running alongside the dv-stack, the `zenoh-remote-api` service provides this on `ws://localhost:10000`.

## Configuration

The Zenoh router URL defaults to `ws://localhost:10000` and can be changed in `frontend/src/App.tsx` (`ZENOH_ROUTER_URL`).

## Build

```bash
./run-fsds.sh build-images --profile monitor
```
