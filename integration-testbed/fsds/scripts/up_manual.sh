#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
"${REPO_ROOT}/scripts/apply_fsds_patches.sh"

device="${1:-${JOYSTICK_DEVICE:-/dev/input/js0}}"
env_file="${REPO_ROOT}/compose/env/default.env"
controller_root="$(cd "${REPO_ROOT}/../fsds-gamepad-controller" && pwd)"

if [[ ! -e "${device}" ]]; then
  die "${EX_CONFIG}" "joystick device not found: ${device}"
fi

docker compose --env-file "${env_file}" \
  -f "${REPO_ROOT}/compose/docker-compose.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.override.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.manual.yml" \
  --profile default --profile manual config >/dev/null

JOYSTICK_DEVICE="${device}" docker compose --env-file "${env_file}" \
  -f "${REPO_ROOT}/compose/docker-compose.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.override.yml" \
  -f "${REPO_ROOT}/compose/docker-compose.manual.yml" \
  --profile default --profile manual up -d --build

record_runtime_env_file "${env_file}"
"${REPO_ROOT}/scripts/test_smoke.sh"
log "MANUAL_STACK_READY: browser=http://127.0.0.1/ joystick=${device} controller=${controller_root}"
