#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
load_pins

require_cmd docker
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
