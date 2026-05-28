#!/usr/bin/env bash
set -euo pipefail

if [ "${ROS_SECURITY_ENABLE:-}" = "true" ]; then
  enclave_dir="${ROS_SECURITY_KEYSTORE}/enclaves/${ROS_SECURITY_ENCLAVE_OVERRIDE#/}"
  if [ ! -f "${enclave_dir}/key.pem" ]; then
    echo "ERROR: SROS2 keystore not found at ${enclave_dir}" >&2
    echo "Run: ./ros2-dv-stack/sros2/generate_keystore.sh" >&2
    exit 1
  fi
fi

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

bridge_executable="${FSDS_BRIDGE_EXECUTABLE:-fsds_ros2_bridge}"
bridge_package="${FSDS_BRIDGE_PACKAGE:-fsds_ros2_bridge}"
prism_namespace="${FSDS_PRISM_NAMESPACE:-fsds/prism}"

ros2 run "${bridge_package}" "${bridge_executable}" \
  --ros-args \
  -r "__ns:=/${FSDS_BRIDGE_NAMESPACE:-fsds}" \
  -p "host_ip:=${FSDS_BRIDGE_RPC_HOST:-localhost}" \
  -p "timeout:=${FSDS_RPC_TIMEOUT_SEC:-120}.0" \
  -p "competition_mode:=${FSDS_BRIDGE_COMPETITION_MODE:-false}" \
  -p "loaded_track_topic:=/${prism_namespace#/}/loaded_track" \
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
