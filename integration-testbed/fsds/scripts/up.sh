#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
"${REPO_ROOT}/scripts/apply_fsds_patches.sh"

profile="default"
if [[ "${1:-}" == "--profile" ]]; then
  profile="${2:-default}"
fi

env_file="${REPO_ROOT}/compose/env/default.env"
if [[ "${profile}" == "local-dev" || "${profile}" == "debug" ]]; then
  env_file="${REPO_ROOT}/compose/env/default.env"
fi

docker compose --env-file "${env_file}" -f "${REPO_ROOT}/compose/docker-compose.yml" -f "${REPO_ROOT}/compose/docker-compose.override.yml" --profile "${profile}" config >/dev/null
docker compose --env-file "${env_file}" -f "${REPO_ROOT}/compose/docker-compose.yml" -f "${REPO_ROOT}/compose/docker-compose.override.yml" --profile "${profile}" up -d --build
record_runtime_env_file "${env_file}"
log "STACK_UP: profile=${profile}"
