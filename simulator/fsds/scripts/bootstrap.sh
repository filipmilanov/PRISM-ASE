#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
load_pins

require_cmd docker

docker_version="$(docker version --format '{{.Server.Version}}' 2>/dev/null || true)"
[[ -n "${docker_version}" ]] || die "${EX_DEPENDENCY}" "Docker daemon is unavailable"
version_ge "${docker_version}" "24.0.0" || die "${EX_DEPENDENCY}" "Docker Engine >= 24 required, found ${docker_version}"
log "BOOTSTRAP_OK: docker=${docker_version}"

compose_version="$(docker compose version --short 2>/dev/null || true)"
[[ -n "${compose_version}" ]] || die "${EX_DEPENDENCY}" "Docker Compose v2 required"
log "BOOTSTRAP_OK: compose=${compose_version}"

die_ue4_image() {
  local image="$1"
  cat >&2 <<'EOF'

========================================
Missing Epic Games UE4 container image:
========================================

This image is hosted on Epic Games' private GHCR registry.
To pull it, you need authenticated access:

  1. Link your GitHub account to your Epic Games account:
     https://www.unrealengine.com/ue-on-github
     → "Sign Up" and follow the account-linking flow.

  2. Create a GitHub Personal Access Token (classic):
     https://github.com/settings/tokens
     → "Generate new token (classic)"
     → Select the "read:packages" scope (nothing else needed).

  3. Log Docker into GHCR:
     docker login ghcr.io -u <your-github-username>

     Paste the PAT as the password when prompted.

  4. Pull the image:
     docker pull IMAGE

     Repeat for the other UE4 image if needed.

These images are large (~40 GB each); budget ~80 GB total.

EOF
  die "${EX_PROPRIETARY}" "missing local UE image: ${image}"
}

if ! docker image inspect "${UE_427_BUILDER_IMAGE}" >/dev/null 2>&1; then
  die_ue4_image "${UE_427_BUILDER_IMAGE}"
fi
log "BOOTSTRAP_OK: ue_builder_image=${UE_427_BUILDER_IMAGE}"

if ! docker image inspect "${UE_427_FULL_IMAGE}" >/dev/null 2>&1; then
  die_ue4_image "${UE_427_FULL_IMAGE}"
fi
log "BOOTSTRAP_OK: ue_full_image=${UE_427_FULL_IMAGE}"

require_gpu="${FSDS_REQUIRE_GPU:-0}"
if ! command -v nvidia-smi >/dev/null 2>&1; then
  if [[ "${require_gpu}" =~ ^(1|true|yes)$ ]]; then
    die "${EX_GPU}" "nvidia-smi required when FSDS_REQUIRE_GPU=${require_gpu}"
  fi
  log "BOOTSTRAP_SKIP: nvidia-smi unavailable; GPU checks skipped (headless CPU-only mode only)"
else
  driver="$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1)"
  version_ge "${driver}" "${NVIDIA_DRIVER_MIN}" || die "${EX_GPU}" "NVIDIA driver >= ${NVIDIA_DRIVER_MIN} required, found ${driver}"
  log "BOOTSTRAP_OK: nvidia_driver=${driver}"

  if docker run --rm --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all "${CUDA_IMAGE}" nvidia-smi >/tmp/fsds-nvidia-smi.log; then
    log "BOOTSTRAP_OK: gpu_container=nvidia-smi"
  elif [[ "${require_gpu}" =~ ^(1|true|yes)$ ]]; then
    die "${EX_GPU}" "Docker GPU runtime check failed; see /tmp/fsds-nvidia-smi.log"
  else
    log "BOOTSTRAP_SKIP: Docker GPU runtime check failed; GPU checks skipped (headless CPU-only mode only)"
  fi
fi

shm_kb="$(df -Pk /dev/shm | awk 'NR==2 {print $2}')"
if (( shm_kb < 2097152 )); then
  die "${EX_CONFIG}" "/dev/shm must be at least 2 GiB"
fi
log "BOOTSTRAP_OK: shm_kb=${shm_kb}"

nofile="$(ulimit -n)"
if (( nofile < 65536 )); then
  die "${EX_CONFIG}" "file descriptor ulimit >= 65536 required, found ${nofile}; run 'ulimit -n 65536' in this shell before bootstrap, or raise the persistent nofile limit for your user/session"
fi
log "BOOTSTRAP_OK: nofile=${nofile}"

free_gb="$(df -Pk "${REPO_ROOT}" | awk 'NR==2 {print int($4 / 1024 / 1024)}')"
if (( free_gb < 60 )); then
  die "${EX_CONFIG}" "at least 60 GiB free disk required, found ${free_gb} GiB"
fi
log "BOOTSTRAP_OK: free_disk_gb=${free_gb}"

assets_dir="$(fsds_assets_dir)"
if check_fsds_assets "${assets_dir}"; then
  log "BOOTSTRAP_OK: fsds_lfs_assets=${assets_dir}"
else
  log "BOOTSTRAP_WARN: FSDS LFS assets are missing or incomplete at ${assets_dir}. $(fsds_assets_fetch_hint)"
fi

log "BOOTSTRAP_READY"
