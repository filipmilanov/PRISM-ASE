#!/usr/bin/env bash
set -euo pipefail

source /opt/fsds/scripts/lib/exit_codes.sh

export ROS_DISTRO="${ROS_DISTRO:-kilted}"
export RMW_IMPLEMENTATION="${RMW_IMPLEMENTATION:-rmw_zenoh_cpp}"
export ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}"
export ZENOH_SESSION_CONFIG_URI="${ZENOH_SESSION_CONFIG_URI:-/config/zenoh/session.host.json5}"

/opt/fsds/scripts/verify_rmw.sh
/opt/fsds/scripts/wait_for_rpc.sh "${FSDS_BRIDGE_RPC_HOST:-localhost}" "${FSDS_BRIDGE_RPC_PORT:-41451}" "${FSDS_RPC_TIMEOUT_SEC:-120}"

set +u
if [[ -f "/opt/ros/${ROS_DISTRO}/setup.bash" ]]; then
  source "/opt/ros/${ROS_DISTRO}/setup.bash"
fi
if [[ -f "/opt/fsds/ros_ws/install/setup.bash" ]]; then
  source "/opt/fsds/ros_ws/install/setup.bash"
fi
set -u

mkdir -p /var/run/fsds-bridge /artifacts/logs/fsds-bridge

bridge_executable="${FSDS_BRIDGE_EXECUTABLE:-fsds_full_system_node}"
bridge_package="${FSDS_BRIDGE_PACKAGE:-tuwr_fsds_bridge}"

ros2 run "${bridge_package}" "${bridge_executable}" \
  --ros-args \
  -r "__ns:=/${FSDS_BRIDGE_NAMESPACE:-fsds}" \
  -p "rpc_host:=${FSDS_BRIDGE_RPC_HOST:-localhost}" \
  -p "rpc_port:=${FSDS_BRIDGE_RPC_PORT:-41451}" \
  -p "competition_mode:=${FSDS_BRIDGE_COMPETITION_MODE:-false}" \
  2>&1 | tee /artifacts/logs/fsds-bridge/bridge.log &
bridge_pid="$!"

if /opt/fsds/scripts/wait_for_topics.sh 30; then
  date -Iseconds > /var/run/fsds-bridge/ready
  echo "BRIDGE_READY: namespace=/${FSDS_BRIDGE_NAMESPACE:-fsds} rmw=${RMW_IMPLEMENTATION} rpc=${FSDS_BRIDGE_RPC_HOST:-localhost}:${FSDS_BRIDGE_RPC_PORT:-41451} at $(date -Iseconds)"
else
  echo "BRIDGE_FAILED: reason=topic_timeout" >&2
  kill "${bridge_pid}" 2>/dev/null || true
  exit "${EX_TIMEOUT}"
fi

wait "${bridge_pid}"
