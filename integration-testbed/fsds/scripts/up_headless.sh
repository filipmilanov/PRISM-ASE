#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
"${REPO_ROOT}/scripts/apply_fsds_patches.sh"

docker compose --env-file "${REPO_ROOT}/compose/env/headless.env" \
  -f "${REPO_ROOT}/compose/docker-compose.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.headless.yml" \
  --profile headless config >/dev/null
docker compose --env-file "${REPO_ROOT}/compose/env/headless.env" \
  -f "${REPO_ROOT}/compose/docker-compose.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.headless.yml" \
  --profile headless up -d --build
record_runtime_env_file "${REPO_ROOT}/compose/env/headless.env"
log "STACK_UP: profile=headless"
