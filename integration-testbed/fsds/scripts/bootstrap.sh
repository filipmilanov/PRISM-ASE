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

if ! docker image inspect "${UE_427_BUILDER_IMAGE}" >/dev/null 2>&1; then
  die "${EX_PROPRIETARY}" "missing local UE builder image: ${UE_427_BUILDER_IMAGE}"
fi
log "BOOTSTRAP_OK: ue_builder_image=${UE_427_BUILDER_IMAGE}"

if ! docker image inspect "${UE_427_FULL_IMAGE}" >/dev/null 2>&1; then
  die "${EX_PROPRIETARY}" "missing local UE full image: ${UE_427_FULL_IMAGE}"
fi
log "BOOTSTRAP_OK: ue_full_image=${UE_427_FULL_IMAGE}"

if ! command -v nvidia-smi >/dev/null 2>&1; then
  die "${EX_GPU}" "nvidia-smi required"
fi

driver="$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1)"
version_ge "${driver}" "${NVIDIA_DRIVER_MIN}" || die "${EX_GPU}" "NVIDIA driver >= ${NVIDIA_DRIVER_MIN} required, found ${driver}"
log "BOOTSTRAP_OK: nvidia_driver=${driver}"

docker run --rm --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all "${CUDA_IMAGE}" nvidia-smi >/tmp/fsds-nvidia-smi.log
log "BOOTSTRAP_OK: gpu_container=nvidia-smi"

shm_kb="$(df -Pk /dev/shm | awk 'NR==2 {print $2}')"
if (( shm_kb < 2097152 )); then
  die "${EX_CONFIG}" "/dev/shm must be at least 2 GiB"
fi
log "BOOTSTRAP_OK: shm_kb=${shm_kb}"

nofile="$(ulimit -n)"
if (( nofile < 65536 )); then
  die "${EX_CONFIG}" "file descriptor ulimit >= 65536 required, found ${nofile}"
fi
log "BOOTSTRAP_OK: nofile=${nofile}"

free_gb="$(df -Pk "${REPO_ROOT}" | awk 'NR==2 {print int($4 / 1024 / 1024)}')"
if (( free_gb < 60 )); then
  die "${EX_CONFIG}" "at least 60 GiB free disk required, found ${free_gb} GiB"
fi
log "BOOTSTRAP_OK: free_disk_gb=${free_gb}"

log "BOOTSTRAP_READY"
