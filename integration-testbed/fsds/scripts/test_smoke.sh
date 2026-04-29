#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

load_runtime_env_file "${FSDS_ENV_FILE:-}"
"${REPO_ROOT}/scripts/verify_rmw.sh"
"${REPO_ROOT}/scripts/wait_for_rpc.sh" "${FSDS_BRIDGE_RPC_HOST:-localhost}" "${FSDS_BRIDGE_RPC_PORT:-41451}" "${FSDS_RPC_TIMEOUT_SEC:-120}"
bridge_container="${COMPOSE_PROJECT_NAME:-fsds}-fsds-bridge-1"
if command -v docker >/dev/null 2>&1 \
  && [[ "$(docker inspect -f '{{.State.Running}}' "${bridge_container}" 2>/dev/null || true)" == "true" ]]; then
  docker exec "${bridge_container}" /opt/fsds/scripts/wait_for_topics.sh 30
else
  "${REPO_ROOT}/scripts/wait_for_topics.sh" 30
fi
if [[ "${FSDS_MODE:-pixelstreaming}" != "headless" ]]; then
  "${REPO_ROOT}/scripts/wait_for_browser.sh" "http://127.0.0.1:${CIRRUS_HTTP_PORT:-8080}/" 60
fi
log "SMOKE_READY"
