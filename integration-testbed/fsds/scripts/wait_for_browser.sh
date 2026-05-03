#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

url="${1:-http://127.0.0.1:${CIRRUS_HTTP_PORT:-8080}/}"
timeout="${2:-60}"
for _ in $(seq 1 "${timeout}"); do
  if curl -fsS "${url}" >/dev/null 2>&1; then
    log "BROWSER_READY: ${url}"
    exit "${EX_OK}"
  fi
  sleep 1
done
die "${EX_TIMEOUT}" "browser endpoint timeout: ${url}"
