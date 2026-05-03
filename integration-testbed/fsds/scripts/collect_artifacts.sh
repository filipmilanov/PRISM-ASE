#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

dest="${REPO_ROOT}/artifacts/collected/$(date +%Y%m%dT%H%M%S)"
mkdir -p "${dest}"
cp -R "${REPO_ROOT}/config" "${dest}/config"
docker ps --format '{{json .}}' > "${dest}/docker-ps.jsonl" 2>/dev/null || true
docker stats --no-stream > "${dest}/docker-stats.txt" 2>/dev/null || true
nvidia-smi > "${dest}/nvidia-smi.txt" 2>/dev/null || true
log "ARTIFACTS_COLLECTED: ${dest}"

