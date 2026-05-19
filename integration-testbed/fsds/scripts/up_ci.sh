#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
"${REPO_ROOT}/scripts/apply_fsds_patches.sh"

if [[ "${1:-}" == "--bridge-network" ]]; then
  env_file="${REPO_ROOT}/compose/env/ci-bridge.env"
  docker compose --env-file "${REPO_ROOT}/compose/env/ci-bridge.env" \
    -f "${REPO_ROOT}/compose/docker-compose.yml" \
    -f "${REPO_ROOT}/compose/docker-compose.ci.yml" \
    -f "${REPO_ROOT}/compose/docker-compose.ci-bridge.yml" \
    --profile ci-bridge up -d --build
  record_runtime_env_file "${env_file}"
  log "STACK_UP: profile=ci-bridge"
else
  env_file="${REPO_ROOT}/compose/env/ci.env"
  docker compose --env-file "${REPO_ROOT}/compose/env/ci.env" \
    -f "${REPO_ROOT}/compose/docker-compose.yml" \
    -f "${REPO_ROOT}/compose/docker-compose.ci.yml" \
    --profile ci up -d --build
  record_runtime_env_file "${env_file}"
  log "STACK_UP: profile=ci"
fi
