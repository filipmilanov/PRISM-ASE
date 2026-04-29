#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
load_pins

require_cmd docker
"${REPO_ROOT}/scripts/apply_fsds_patches.sh"

images=(
  "simulator-builder:docker/simulator-builder/Dockerfile:false"
  "simulator-runtime:docker/simulator-runtime/Dockerfile:false"
  "ros-bridge:docker/ros-bridge/Dockerfile:true"
  "zenoh-router:docker/zenoh-router/Dockerfile:true"
  "pixelstream-signalling:SignallingWebServer/Dockerfile:true:third_party/PixelStreamingInfrastructure"
  "coturn:docker/coturn/Dockerfile:true"
  "test-runner:docker/test-runner/Dockerfile:true"
  "autonomy-test-client:docker/autonomy-test-client/Dockerfile:true"
)

for spec in "${images[@]}"; do
  IFS=: read -r name dockerfile distributable context_override <<<"${spec}"
  context="${REPO_ROOT}"
  if [[ -n "${context_override:-}" ]]; then
    context="${REPO_ROOT}/${context_override}"
  fi
  extra_args=()
  if [[ "${name}" == "pixelstream-signalling" ]]; then
    extra_args+=(--label "com.fsds.distributable=true")
  fi
  docker build \
    --build-arg "UE_427_BUILDER_IMAGE=${UE_427_BUILDER_IMAGE}" \
    --build-arg "ROS_DISTRO=${ROS_DISTRO}" \
    --build-arg "VCS_REF=local" \
    --build-arg "BUILD_DATE=$(date -Iseconds)" \
    "${extra_args[@]}" \
    -f "${context}/${dockerfile}" \
    -t "fsds/${name}:local" \
    "${context}"
  actual="$(docker image inspect "fsds/${name}:local" --format '{{ index .Config.Labels "com.fsds.distributable" }}')"
  [[ "${actual}" == "${distributable}" ]] || die "${EX_SECURITY}" "bad distributable label for ${name}: ${actual}"
  log "IMAGE_READY: fsds/${name}:local distributable=${actual}"
done

log "IMAGES_READY"
