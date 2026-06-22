#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
load_pins

require_cmd docker

# Guard against building from a bare checkout: the ros-bridge Dockerfile
# expects the assembled third_party/fsds source tree (base assets + patch);
# without it colcon exits 0 on an empty workspace, yielding a broken image.
bridge_manifest="${REPO_ROOT}/third_party/fsds/ros2/src/fsds_ros2_bridge/package.xml"
if [[ ! -f "${bridge_manifest}" ]]; then
  die "${EX_CONFIG}" "FSDS source tree is not assembled (missing ${bridge_manifest#"${REPO_ROOT}/"}). Build images via 'run-fsds.sh build-images' or scripts/build_images.sh, which merge the base archive + patch overlay first."
fi

mkdir -p "${REPO_ROOT}/artifacts/ros_ws"
build_date="${FSDS_BUILD_DATE:-local}"
docker build \
  --build-arg "ROS_DISTRO=${ROS_DISTRO}" \
  --build-arg "VCS_REF=${FS_MSGS_REF}" \
  --build-arg "BUILD_DATE=${build_date}" \
  -f "${REPO_ROOT}/docker/ros-bridge/Dockerfile" \
  -t fsds/ros-bridge:local \
  "${REPO_ROOT}"
log "ROS_WORKSPACE_IMAGE_READY: fsds/ros-bridge:local"
