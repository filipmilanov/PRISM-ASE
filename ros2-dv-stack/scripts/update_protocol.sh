#!/usr/bin/env bash
set -euo pipefail
#
# update_protocol.sh
#
# Regenerate ros2-dv-stack/contracts/protocol.json with current RIHS01 hashes.
# Runs inside the fsds/sim-control container, which has all required ROS 2
# interface types (rcl_interfaces, sim_control, nav_msgs, etc.).
#
# Usage:
#   ./ros2-dv-stack/scripts/update_protocol.sh
#
# Requirements:
#   - Docker
#   - fsds/sim-control:local image built

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
IMAGE="fsds/sim-control:local"
SCRIPT="/opt/ros2-dv-stack/ros2-dv-stack/scripts/generate_protocol_contract.py"
OUTPUT="/opt/ros2-dv-stack/ros2-dv-stack/contracts/protocol.json"

echo "==> Generating protocol.json inside ${IMAGE} ..."
docker run --rm \
  -v "${REPO_ROOT}:/opt/ros2-dv-stack" \
  --entrypoint bash \
  "${IMAGE}" \
  -lc "
    set -eo pipefail
    source /opt/ros/\${ROS_DISTRO}/setup.bash
    source /opt/fsds/ros_ws/install/setup.bash
    python3 ${SCRIPT} -o ${OUTPUT}
  "

echo "==> Done: ${REPO_ROOT}/ros2-dv-stack/contracts/protocol.json"

# Copy into fsds-monitor frontend so it's available at build time
MONITOR_SRC="${REPO_ROOT}/simulator/fsds-monitor/frontend/src/protocol.json"
cp "${REPO_ROOT}/ros2-dv-stack/contracts/protocol.json" "${MONITOR_SRC}"
echo "==> Copied to: ${MONITOR_SRC}"
