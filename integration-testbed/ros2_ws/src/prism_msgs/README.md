# prism_msgs

`prism_msgs` defines the ROS 2 message contracts used by the integration testbed. It is the local wire-schema package for the synthetic publisher and the adapter-facing data path.

## Messages

- `Cone.msg`: `geometry_msgs/Pose pose`, `uint8 color`, `uint8 source`, `float32 confidence`
- `ConeArray.msg`: `std_msgs/Header header`, `Cone[] cones`
- `CarState.msg`: `std_msgs/Header header`, `geometry_msgs/Pose pose`, `geometry_msgs/Twist velocity`, `float64 current_steering_angle`

Cone enum values:

- `color`: `UNKNOWN=0`, `YELLOW=1`, `BLUE=2`, `ORANGE_SMALL=3`, `ORANGE_BIG=4`
- `source`: `SENSOR=0`, `MANUAL=1`, `SYNTHETIC=2`

`CarState` mirrors the TUWR `common_msgs/CarState` field layout by convention only. The testbed does not depend on `common_msgs`.

CDR note:

- `ConeArray` and `CarState` both contain variable-length fields through nested ROS types, so downstream serializers must load the generated ROS schemas rather than hand-maintaining fixed-size layouts.

## Services

- `GetParameters.srv`: adapter-facing indexed parameter lookup. Returns `parameters` and `errors` arrays aligned with the requested names.
- `SetParameters.srv`: adapter-facing indexed parameter write contract. Returns one `SetParametersResult` per input parameter.
- `DescribeParameters.srv`: adapter-facing descriptor lookup for request validation and CLI-side type coercion.

## Build

```sh
source /opt/ros/kilted/setup.bash
colcon build --packages-select prism_msgs
```

## Schema Regeneration

If any `.msg` or `.srv` file changes, rebuild the ROS workspace first and then rerun any downstream schema-collection step that consumes these interfaces so generated artifacts stay aligned with the ROS source of truth.
