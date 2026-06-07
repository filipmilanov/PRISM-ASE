#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/prepare_fsds_patch.sh"
load_pins

require_cmd docker
require_cmd patch
require_cmd rsync

fsds_root="${FSDS_SOURCE_DIR:-${REPO_ROOT}/third_party/fsds}"
assets_dir="${REPO_ROOT}/third_party/fsds-lfs-assets"
patch_file="${REPO_ROOT}/third_party/fsds-lfs-assets.patch"
build_date="${FSDS_BUILD_DATE:-local}"
track_generator_dir="${REPO_ROOT}/../track-generator"
track_generator_image="${FSDS_TRACK_GENERATOR_IMAGE:-fsds/track-generator:local}"

require_fsds_assets "${assets_dir}"
prepare_fsds_patch "${fsds_root}" "${assets_dir}" "${patch_file}"

if [[ -d "${assets_dir}" ]] && [[ -f "${patch_file}" ]]; then
  tmp_ctx="$(mktemp -d)"
  trap 'rm -rf "${tmp_ctx}"' EXIT
  rsync -a "${REPO_ROOT}/" "${tmp_ctx}/"
  mkdir -p "${tmp_ctx}/third_party/fsds"
  cp -a "${assets_dir}/." "${tmp_ctx}/third_party/fsds/"
  chmod -R u+w "${tmp_ctx}"
  cd "${tmp_ctx}/third_party/fsds" && patch -p1 -s < "${patch_file}"
  context="${tmp_ctx}"
  log "FSDS_BUILD_CTX: merged base+patch at ${tmp_ctx}"
else
  context="${REPO_ROOT}"
fi

log "FSDS_TRACK_GENERATOR_BUILD: ${track_generator_image}"
docker build \
  -f "${track_generator_dir}/Dockerfile" \
  -t "${track_generator_image}" \
  "${track_generator_dir}"

mkdir -p "${context}/tracks"
log "FSDS_TRACK_GENERATOR_RUN: output=${context}/tracks/default_track.json"
docker run --rm \
  --user "$(id -u):$(id -g)" \
  -v "${context}/tracks:/out" \
  "${track_generator_image}" generate \
  --length 350.0 \
  --width 5.0 \
  --seed 0 \
  --name default_track \
  --output /out/default_track.json

images=(
  "simulator-builder:docker/simulator-builder/Dockerfile:false"
  "simulator-runtime:docker/simulator-runtime/Dockerfile:false"
  "ros-bridge:docker/ros-bridge/Dockerfile:true"
  "zenoh-router:docker/zenoh-router/Dockerfile:true"
  "autonomy-test-client:docker/autonomy-test-client/Dockerfile:true"
  "sim-control:fsds/docker/sim-control/Dockerfile:true:${REPO_ROOT}/.."
  "gamepad-controller:fsds-gamepad-controller/docker/Dockerfile:true:${REPO_ROOT}/.."
  "monitor:simulator/fsds-monitor/docker/Dockerfile:true:${REPO_ROOT}/../.."
)

for spec in "${images[@]}"; do
  IFS=: read -r name dockerfile distributable context_override <<<"${spec}"
  ctx="${context}"
  if [[ -n "${context_override:-}" ]]; then
    if [[ "${context_override}" = /* ]]; then
      ctx="${context_override}"
    else
      ctx="${context}/${context_override}"
    fi
  fi
  docker build \
    --build-arg "UE_427_BUILDER_IMAGE=${UE_427_BUILDER_IMAGE}" \
    --build-arg "ROS_DISTRO=${ROS_DISTRO}" \
    --build-arg "VCS_REF=local" \
    --build-arg "BUILD_DATE=${build_date}" \
    "${extra_args[@]}" \
    -f "${ctx}/${dockerfile}" \
    -t "fsds/${name}:local" \
    "${ctx}"
  actual="$(docker image inspect "fsds/${name}:local" --format '{{ index .Config.Labels "com.fsds.distributable" }}')"
  [[ "${actual}" == "${distributable}" ]] || die "${EX_SECURITY}" "bad distributable label for ${name}: ${actual}"
  log "IMAGE_READY: fsds/${name}:local distributable=${actual}"
done

log "IMAGES_READY"
