# prism_mock_stack

`prism_mock_stack` is the synthetic ROS 2 publisher used by the integration testbed. It hosts a stand-in node named `pure_pursuit_controller`, publishes deterministic mock topics, and exposes the parameter backend consumed by the adapter integration path.

The fixed ROS node name exists to match the rest of the testbed contract. This package does not implement the Pure Pursuit control algorithm; it only simulates the topics and parameters that the later integration path expects to find under `/pure_pursuit_controller`.

## Runtime

The package publishes:

- `/cones` as `prism_msgs/ConeArray` at 1 Hz
- `/paths/global_path` as `nav_msgs/Path` at 1 Hz
- `/carstate` as `prism_msgs/CarState` at 20 Hz

The stand-in node declares these parameters on `/pure_pursuit_controller`:

- `wheelbase`
- `lookahead`
- `kp`
- `kd`
- `ki`
- `velocity_desired`
- `track_path`

## Standalone Run

```sh
source /opt/ros/kilted/setup.bash
colcon build --packages-select prism_msgs prism_mock_stack
source install/setup.bash
ros2 run prism_mock_stack mock_publisher
```

The package expects a Zenoh router to already be reachable via `rmw_zenoh_cpp`.
In the integration testbed, bring up the router first with
`docker compose up -d --wait zenohd`.

To point another component at a different publisher, target the same topic names and parameter service names exposed by the `/pure_pursuit_controller` stand-in.

## Track Layouts

`tracks/track.json` is a byte-for-byte copy of `fsg23.json` from https://github.com/papalotis/layout-merchant. The package has no runtime dependency on that project; it only consumes the JSON layout format.

Schema fields used by the loader:

- `x`: cone x-coordinates in meters
- `y`: cone y-coordinates in meters
- `color`: cone color enum array where `1` is left/yellow, `2` is right/blue, `3` is orange small, and `4` is orange big
- `start_position`: `[x, y]` in meters
- `start_orientation`: heading in degrees

The timing-line fields may be present but are ignored by this package.

To swap layouts, replace `tracks/track.json` with another file that follows the same schema, or override the read-only `track_path` parameter before node startup with a different installed layout path.

## Tests

Package tests run with:

```sh
source /opt/ros/kilted/setup.bash
colcon test --packages-select prism_mock_stack prism_msgs
colcon test-result --verbose
```

When these tests run under `rmw_zenoh_cpp`, the Zenoh router must already be
running. In the integration testbed, start it first with
`docker compose up -d --wait zenohd`.
