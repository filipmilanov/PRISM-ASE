#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FSDS_DIR="${ROOT_DIR}/fsds"

# shellcheck source=fsds/scripts/lib/common.sh
source "${FSDS_DIR}/scripts/lib/common.sh"

MODE="start"
BUILD_TARGET="default"
BUILD=1
RUN_SMOKE=1
ENV_FILE="${FSDS_ENV_FILE:-${FSDS_DIR}/compose/env/default.env}"
DEVICE="${JOYSTICK_DEVICE:-/dev/input/js0}"
CUSTOM_ENV_FILE=0
SMOKE_ALREADY_RUN=0

usage() {
  cat <<'EOF'
Usage: ./run-fsds.sh [options]

Modes:
  --start           Start the default FSDS stack with Pixel Streaming. This is the default.
  --stop            Stop and remove the FSDS/manual Compose stack.
  --manual          Start the default FSDS stack plus manual gamepad control.
  --build-only      Build the selected stack images, then exit.

Options:
  --device PATH     Joystick device for --manual. Defaults to JOYSTICK_DEVICE or /dev/input/js0.
  --env-file PATH   Compose env file. Defaults to fsds/compose/env/default.env.
  --start-only      Skip image builds and start existing images/containers.
  --no-smoke        Skip FSDS smoke checks after startup.
  -h, --help        Show this help text.

Examples:
  ./run-fsds.sh
  ./run-fsds.sh --start-only
  ./run-fsds.sh --manual --device /dev/input/js0
  ./run-fsds.sh --stop

Visual output:
  http://127.0.0.1/

Manual controls:
  A button       Deadman, must be held for throttle/steering
  Left stick X   Steering
  Right trigger  Throttle
  Left trigger   Brake
  B button       Full brake
EOF
}

while (($# > 0)); do
  case "$1" in
    --start)
      MODE="start"
      BUILD_TARGET="default"
      ;;
    --stop)
      MODE="stop"
      ;;
    --manual)
      if [[ "${MODE}" != "build_only" ]]; then
        MODE="manual"
      fi
      BUILD_TARGET="manual"
      ;;
    --build-only)
      MODE="build_only"
      ;;
    --device)
      shift
      if (($# == 0)); then
        echo "Missing value for --device" >&2
        usage >&2
        exit "${EX_USAGE}"
      fi
      DEVICE="$1"
      ;;
    --env-file)
      shift
      if (($# == 0)); then
        echo "Missing value for --env-file" >&2
        usage >&2
        exit "${EX_USAGE}"
      fi
      ENV_FILE="$1"
      CUSTOM_ENV_FILE=1
      ;;
    --start-only)
      BUILD=0
      ;;
    --no-smoke)
      RUN_SMOKE=0
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit "${EX_USAGE}"
      ;;
  esac
  shift
done

[[ -f "${ENV_FILE}" ]] || die "${EX_CONFIG}" "env file not found: ${ENV_FILE}"
"${FSDS_DIR}/scripts/apply_fsds_patches.sh"

export COMPOSE_BAKE="${COMPOSE_BAKE:-false}"
export DOCKER_BUILDKIT="${DOCKER_BUILDKIT:-1}"

if [[ "${DOCKER_BUILDKIT}" == "0" ]]; then
  die "${EX_CONFIG}" "run-fsds.sh requires DOCKER_BUILDKIT=1"
fi

compose_base_args() {
  printf '%s\n' \
    --env-file "${ENV_FILE}" \
    -f "${FSDS_DIR}/compose/docker-compose.yml" \
    -f "${FSDS_DIR}/compose/docker-compose.override.yml"
}

compose_manual_args() {
  compose_base_args
  printf '%s\n' -f "${FSDS_DIR}/compose/docker-compose.manual.yml"
}

start_default() {
  local compose_args=()
  local up_args=(-d)
  mapfile -t compose_args < <(compose_base_args)
  if [[ "${BUILD}" == "1" ]]; then
    up_args+=(--build)
  fi

  log "Starting FSDS default stack."
  docker compose "${compose_args[@]}" --profile default up "${up_args[@]}"
  record_runtime_env_file "${ENV_FILE}"
}

start_manual() {
  if [[ ! -e "${DEVICE}" ]]; then
    die "${EX_CONFIG}" "joystick device not found: ${DEVICE}"
  fi
  if [[ "${BUILD}" == "1" && "${RUN_SMOKE}" == "1" && "${CUSTOM_ENV_FILE}" == "0" ]]; then
    JOYSTICK_DEVICE="${DEVICE}" "${FSDS_DIR}/scripts/up_manual.sh" "${DEVICE}"
    SMOKE_ALREADY_RUN=1
    return
  fi

  local compose_args=()
  local up_args=(-d)
  mapfile -t compose_args < <(compose_manual_args)
  if [[ "${BUILD}" == "1" ]]; then
    up_args+=(--build)
  fi

  log "Starting FSDS manual stack with joystick ${DEVICE}."
  JOYSTICK_DEVICE="${DEVICE}" docker compose "${compose_args[@]}" \
    --profile default --profile manual up "${up_args[@]}"
  record_runtime_env_file "${ENV_FILE}"
}

build_selected() {
  local compose_args=()
  case "${BUILD_TARGET}" in
    manual)
      mapfile -t compose_args < <(compose_manual_args)
      log "Building FSDS default and manual-control images."
      JOYSTICK_DEVICE="${DEVICE}" docker compose "${compose_args[@]}" \
        --profile default --profile manual build
      ;;
    *)
      mapfile -t compose_args < <(compose_base_args)
      log "Building FSDS default images."
      docker compose "${compose_args[@]}" --profile default build
      ;;
  esac
}

stop_stack() {
  local compose_args=()
  mapfile -t compose_args < <(compose_manual_args)
  log "Stopping FSDS stack."
  docker compose "${compose_args[@]}" --profile default --profile manual down -v
}

run_smoke() {
  if [[ "${RUN_SMOKE}" != "1" || "${SMOKE_ALREADY_RUN}" == "1" ]]; then
    return
  fi
  "${FSDS_DIR}/scripts/test_smoke.sh"
}

case "${MODE}" in
  start)
    start_default
    run_smoke
    log "FSDS_STACK_READY: browser=http://127.0.0.1/"
    ;;
  manual)
    start_manual
    run_smoke
    log "FSDS_MANUAL_READY: browser=http://127.0.0.1/ joystick=${DEVICE}"
    ;;
  stop)
    stop_stack
    log "FSDS_STACK_STOPPED"
    ;;
  build_only)
    build_selected
    log "FSDS_BUILD_READY"
    ;;
  *)
    die "${EX_USAGE}" "unsupported mode: ${MODE}"
    ;;
esac
