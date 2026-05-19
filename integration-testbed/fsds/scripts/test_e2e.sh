#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

load_runtime_env_file "${FSDS_ENV_FILE:-}"
mkdir -p "${REPO_ROOT}/artifacts/e2e"
"${REPO_ROOT}/scripts/wait_for_browser.sh" "http://127.0.0.1:${CIRRUS_HTTP_PORT:-8080}/" 60
log "E2E_READY: browser health reachable; full WebRTC frame validation requires Playwright runtime"
