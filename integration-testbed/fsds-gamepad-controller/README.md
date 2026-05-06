# FSDS Gamepad Controller

FSDS Gamepad Controller is the Deno/TypeScript joystick-to-control bridge for
FSDS. It reads a Linux joystick device, defaults to `/dev/input/js0`, and
publishes `fs_msgs/msg/ControlCommand` to `/fsds/control_command` through
`zenoh-ts`.

![Screen Recording](fsds-gamepad.mp4)

## Start

```bash
deno task start -- --device /dev/input/js0
```

Device selection precedence:

1. `--device <path>`
2. `JOYSTICK_DEVICE`
3. `/dev/input/js0`

## Local Checks

```bash
deno task test-manual
```

## Manual Driving

Use the existing FSDS Pixel Streaming page at `http://127.0.0.1/` for display.
For a kiosk-style browser window:

```bash
chromium --app=http://127.0.0.1/
```

Start the controller against an already running FSDS stack:

```bash
deno task start -- --device /dev/input/js0
```

## Contract

- Control topic: `/fsds/control_command`
- ROS type: `fs_msgs/msg/ControlCommand`
- Source message file: `../fsds/third_party/ros_src/fs_msgs/msg/ControlCommand.msg`
- Fields published by this controller: `std_msgs/Header header`, `float64 throttle`, `float64 steering`, `float64 brake`
- Default `ROS_DOMAIN_ID`: `42`
- Generated contract file: `config/contract.fsds.json`
- Verified type hash: `RIHS01_8017541b748d956d6360e1fe2bd17d04a4c9aa148436cabda1f3c5bbc7dfc62e`

The controller publishes ROS 2 CDR/XCDR1 bytes directly through
`@eclipse-zenoh/zenoh-ts`; it does not use a ROS client library or DDS fallback.

## Zenoh Remote API

`zenoh-ts` connects through `zenoh-plugin-remote-api` over WebSocket:

```text
ws://127.0.0.1:10000
```

The local sidecar image is built from Eclipse Zenoh's `zenoh-ts` repository at
the pinned commit in `docker/zenoh-remote-api.Dockerfile`. Its config connects
to the existing FSDS `rmw_zenohd` router at `tcp/127.0.0.1:7447` and binds the
WebSocket listener to loopback.

## Mapping

Default F710 mapping:

- left stick X: steering
- right trigger: throttle
- left trigger: brake
- A button: deadman
- B button: immediate brake

These defaults match the common Logitech F710/Xbox-compatible Linux joystick
layout in XInput mode. DInput mode can expose different axis and button numbers;
run `JOYSTICK_DEVICE=/dev/input/js0 deno task probe-gamepad`, then override the
mapping with environment variables or `config/mapping.f710.json` if needed.

## Safety

- deadman released: throttle `0`, steering `0`, brake `1`
- brake button: throttle `0`, steering `0`, brake `1`
- stale/disconnected input: throttle `0`, steering `0`, brake `1`
- shutdown: publishes at least three safe-stop commands

If `/dev/input/js0` is not readable, prefer adding the host user to the
appropriate input group or a udev rule.

## Environment

| Variable | Default |
|---|---|
| `ZENOH_ROUTER_URL` | `ws://127.0.0.1:10000` |
| `ROS_DOMAIN_ID` | `42` |
| `CONTROL_TOPIC` | `/fsds/control_command` |
| `JOYSTICK_DEVICE` | `/dev/input/js0` |
| `CONTROL_RATE_HZ` | `50` |
| `DEADMAN_BUTTON` | `0` |
| `BRAKE_BUTTON` | `1` |
| `STEERING_AXIS` | `0` |
| `THROTTLE_AXIS` | `5` |
| `BRAKE_AXIS` | `2` |
| `STEERING_DEADZONE` | `0.05` |
| `DRY_RUN` | `false` |
| `MOCK_JOYSTICK_FILE` | unset |

Use `DRY_RUN=true` or `--dry-run --mock-joystick-file ...` to validate command
mapping without a running FSDS stack.

## Troubleshooting

- If the controller reports no input, verify that the joystick device is
  readable and that `JOYSTICK_DEVICE` points at the correct `/dev/input/js*`
  path.
- If the browser or controller cannot connect, confirm that the FSDS stack is
  running and that `ZENOH_ROUTER_URL` matches the local WebSocket endpoint.
- If manual driving behaves as expected in `DRY_RUN` but not on the live stack,
  check the safety inputs and the published control topic in the contract file.
