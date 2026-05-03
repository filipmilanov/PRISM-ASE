#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

env_file="${1:-${REPO_ROOT}/compose/env/default.env}"
docker compose --env-file "${env_file}" -f "${REPO_ROOT}/compose/docker-compose.yml" -f "${REPO_ROOT}/compose/docker-compose.override.yml" down --remove-orphans
log "STACK_DOWN: env_file=${env_file}"

