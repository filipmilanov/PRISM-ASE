#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

timeout="${1:-30}"
ros_distro="${ROS_DISTRO:-kilted}"
topics=(
  "/fsds/control_command"
  "/fsds/gss"
  "/can2/as_master_state"
  "/mission_state"
)

set +u
if [[ -f "/opt/ros/${ros_distro}/setup.bash" ]]; then
  source "/opt/ros/${ros_distro}/setup.bash"
fi
if [[ -f "/opt/fsds/ros_ws/install/setup.bash" ]]; then
  source "/opt/fsds/ros_ws/install/setup.bash"
fi
set -u

if command -v ros2 >/dev/null 2>&1; then
  for _ in $(seq 1 "${timeout}"); do
    list="$(ros2 topic list 2>/dev/null || true)"
    ok=1
    for topic in "${topics[@]}"; do
      grep -qx "${topic}" <<<"${list}" || ok=0
    done
    if [[ "${ok}" == "1" ]]; then
      log "TOPICS_READY"
      exit "${EX_OK}"
    fi
    sleep 1
  done
fi

die "${EX_TIMEOUT}" "expected ROS topics not visible"
