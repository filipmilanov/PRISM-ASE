#!/usr/bin/env bash
set -euo pipefail

export RMW_IMPLEMENTATION="${RMW_IMPLEMENTATION:-rmw_zenoh_cpp}"
export ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}"
export ROS_DISTRO="${ROS_DISTRO:-kilted}"
export ZENOH_SESSION_CONFIG_URI="${ZENOH_SESSION_CONFIG_URI:-/config/zenoh/session.host.json5}"
export ZENOH_CONFIG_OVERRIDE="${ZENOH_CONFIG_OVERRIDE:-transport/shared_memory/enabled=false}"
export AMENT_TRACE_SETUP_FILES="${AMENT_TRACE_SETUP_FILES:-}"

set +u
source "/opt/ros/${ROS_DISTRO}/setup.bash"
if [[ -f "/opt/fsds/ros_ws/install/setup.bash" ]]; then
  source "/opt/fsds/ros_ws/install/setup.bash"
fi
source "/opt/fsds-gamepad-controller/install/setup.bash"
set -u

exec ros2 run fsds_gamepad_controller gamepad_controller \
  --ros-args \
  --params-file "/opt/fsds-gamepad-controller/install/fsds_gamepad_controller/share/fsds_gamepad_controller/config/mapping.f710.yaml"