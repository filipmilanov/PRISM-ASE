#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

if [[ "${RMW_IMPLEMENTATION:-}" != "rmw_zenoh_cpp" ]]; then
  die "${EX_CONFIG}" "RMW_IMPLEMENTATION must be rmw_zenoh_cpp, found ${RMW_IMPLEMENTATION:-unset}"
fi

if env | grep -E '^(FASTRTPS|CYCLONEDDS|ROS_DISCOVERY_SERVER)=' >/dev/null; then
  die "${EX_CONFIG}" "DDS-specific middleware environment is not supported"
fi

log "RMW_OK: rmw_zenoh_cpp"

