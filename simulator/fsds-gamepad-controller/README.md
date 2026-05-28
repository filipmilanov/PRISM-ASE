# FSDS Gamepad Controller

ROS 2 Python node that reads a Linux joystick device (`/dev/input/js0`) and publishes `fs_msgs/ControlCommand` to `/fsds/control_command` via `rmw_zenoh_cpp`.

## Quickstart

```bash
./simulator/run-fsds.sh --profile x11,gamepad up
```

The `gamepad` profile attaches the controller to a running FSDS stack.

## Mapping

Default Logitech F710 layout (see `config/mapping.f710.yaml`):

| Control | Axis/Button |
|---|---|
| Left stick X | steering (axis 0) |
| Right trigger | throttle (axis 5) |
| Left trigger | brake (axis 2) |
| B button | immediate brake (button 1) |

Mapping can be overridden via ROS 2 parameters:
```bash
--ros-args -p steering_axis:=0 -p throttle_axis:=5 -p brake_axis:=2 -p brake_button:=1
```

## Safety

On brake button or device failure: throttle 0, steering 0, brake 1 (full stop). On shutdown, publishes a final safe-stop command.
