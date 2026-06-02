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
DV_IMAGE="dv-stack/dv-path-follower:local"
TYPE_HASHES_DIR="${REPO_ROOT}/ros2-dv-stack/contracts/type_hashes"

# Extract type-hash JSONs from the dv_path_follower image so the generation
# script can discover hashes for messages only built there (e.g. fs_msgs).
if docker image inspect "${DV_IMAGE}" >/dev/null 2>&1; then
  echo "==> Extracting type hashes from ${DV_IMAGE} ..."
  docker run --rm -v "${TYPE_HASHES_DIR}:/out" --entrypoint bash "${DV_IMAGE}" -c "find /out -mindepth 1 -delete"
  mkdir -p "${TYPE_HASHES_DIR}"
  docker run --rm \
    -v "${TYPE_HASHES_DIR}:/out" \
    --entrypoint bash \
    "${DV_IMAGE}" \
    -c "
      if [[ -d /opt/dv/ros2_ws/install ]]; then
        find /opt/dv/ros2_ws/install -path '*/share/*/msg/*.json' -o -path '*/share/*/srv/*.json' \
          | while read -r f; do
            rel=\"\${f#/opt/dv/ros2_ws/install/}\"
            mkdir -p \"\$(dirname /out/\${rel})\"
            cp \"\$f\" \"/out/\${rel}\"
          done
      fi
    "
  echo "==> Extracted type hashes to ${TYPE_HASHES_DIR}"
else
  echo "==> Warning: ${DV_IMAGE} not found — hashes for fs_msgs may be reused from cache"
fi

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

# fsds-monitor frontend and main frontend reference the authoritative
# protocol.json via symlinks — no copy needed.
