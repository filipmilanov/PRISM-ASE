#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

host="${1:-${FSDS_BRIDGE_RPC_HOST:-localhost}}"
port="${2:-${FSDS_BRIDGE_RPC_PORT:-41451}}"
timeout="${3:-${FSDS_RPC_TIMEOUT_SEC:-120}}"

for _ in $(seq 1 "${timeout}"); do
  if nc -z "${host}" "${port}" >/dev/null 2>&1; then
    log "RPC_READY: ${host}:${port}"
    exit "${EX_OK}"
  fi
  sleep 1
done
die "${EX_TIMEOUT}" "RPC timeout: ${host}:${port}"

