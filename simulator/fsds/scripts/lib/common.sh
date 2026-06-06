#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

source "${SCRIPT_DIR}/lib/exit_codes.sh"

log() {
  printf '%s %s\n' "$(date -Iseconds)" "$*"
}

die() {
  local code="$1"
  shift
  printf '%s ERROR: %s\n' "$(date -Iseconds)" "$*" >&2
  exit "${code}"
}

load_pins() {
  set -a
  # shellcheck source=/dev/null
  source "${REPO_ROOT}/config/pins.env"
  set +a
}

record_runtime_env_file() {
  local env_file="$1"
  mkdir -p "${REPO_ROOT}/.runtime"
  printf '%s\n' "${env_file}" > "${REPO_ROOT}/.runtime/current-env"
}

load_runtime_env_file() {
  local env_file="${1:-}"
  if [[ -z "${env_file}" && -f "${REPO_ROOT}/.runtime/current-env" ]]; then
    env_file="$(<"${REPO_ROOT}/.runtime/current-env")"
  fi
  if [[ -z "${env_file}" ]]; then
    env_file="${REPO_ROOT}/compose/env/default.env"
  fi
  [[ -f "${env_file}" ]] || die "${EX_CONFIG}" "runtime env file not found: ${env_file}"
  set -a
  # shellcheck source=/dev/null
  source "${env_file}"
  set +a
}

compose_file_args() {
  printf '%s\n' -f "${REPO_ROOT}/compose/docker-compose.yml" -f "${REPO_ROOT}/compose/docker-compose.override.yml"
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "${EX_DEPENDENCY}" "missing command: $1"
}

version_ge() {
  printf '%s\n%s\n' "$2" "$1" | sort -V -C
}
