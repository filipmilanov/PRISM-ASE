#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

load_runtime_env_file "${FSDS_ENV_FILE:-}"
"${REPO_ROOT}/scripts/verify_rmw.sh"
"${REPO_ROOT}/scripts/wait_for_rpc.sh" "${FSDS_BRIDGE_RPC_HOST:-localhost}" "${FSDS_BRIDGE_RPC_PORT:-41451}" "${FSDS_RPC_TIMEOUT_SEC:-120}"
bridge_container="${COMPOSE_PROJECT_NAME:-fsds}-fsds-bridge-1"
if command -v docker >/dev/null 2>&1 \
  && [[ "$(docker inspect -f '{{.State.Running}}' "${bridge_container}" 2>/dev/null || echo false)" == "true" ]]; then
  docker exec "${bridge_container}" /opt/fsds/scripts/wait_for_topics.sh 30
else
  "${REPO_ROOT}/scripts/wait_for_topics.sh" 30
fi
# Verify sim_control node publishes status if the container is running
control_container="${COMPOSE_PROJECT_NAME:-fsds}-fsds-control-1"
prism_namespace="${FSDS_PRISM_NAMESPACE:-fsds/prism}"
if command -v docker >/dev/null 2>&1 \
  && [[ "$(docker inspect -f '{{.State.Running}}' "${control_container}" 2>/dev/null || echo false)" == "true" ]]; then
  docker exec "${control_container}" bash -c \
    "source /opt/ros/\${ROS_DISTRO:-kilted}/setup.bash && source /opt/fsds/ros_ws/install/setup.bash && timeout 5 ros2 topic echo --once /${prism_namespace#/}/status std_msgs/msg/String" \
    || log "WARN: sim_control status topic not yet available"
fi
log "SMOKE_READY"
