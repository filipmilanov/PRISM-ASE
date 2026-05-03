#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

require_cmd git

fsds_root="${FSDS_SOURCE_DIR:-${REPO_ROOT}/third_party/fsds}"
pixelstream_root="${PIXELSTREAMING_SOURCE_DIR:-${REPO_ROOT}/third_party/PixelStreamingInfrastructure}"

fsds_patch_files=(
  "${REPO_ROOT}/patches/fsds/disable-openxr.patch"
  "${REPO_ROOT}/patches/fsds/default-airsim-runtime.patch"
  "${REPO_ROOT}/patches/fsds-airsim/scoped-check-macro.patch"
  "${REPO_ROOT}/patches/fsds-airsim/start-api-server.patch"
)

pixelstream_patch_files=(
  "${REPO_ROOT}/patches/pixelstreaming-infrastructure/browser-send-offer-player-connected.patch"
)

apply_patch_set() {
  local repo_root="$1"
  shift
  local patch_files=("$@")

  if [[ ! -d "${repo_root}/.git" && ! -f "${repo_root}/.git" ]]; then
    die "${EX_PROPRIETARY}" "Git checkout missing at ${repo_root}"
  fi

  for patch_file in "${patch_files[@]}"; do
    if git -C "${repo_root}" apply --check "${patch_file}" >/dev/null 2>&1; then
      git -C "${repo_root}" apply "${patch_file}" >/dev/null
      log "PATCH_APPLIED: repo=$(basename "${repo_root}") patch=${patch_file}"
    elif git -C "${repo_root}" apply --reverse --check "${patch_file}" >/dev/null 2>&1; then
      log "PATCH_PRESENT: repo=$(basename "${repo_root}") patch=${patch_file}"
    else
      die "${EX_SOFTWARE}" "Patch cannot be applied cleanly: ${patch_file}"
    fi
  done
}

apply_patch_set "${fsds_root}" "${fsds_patch_files[@]}"
apply_patch_set "${pixelstream_root}" "${pixelstream_patch_files[@]}"
