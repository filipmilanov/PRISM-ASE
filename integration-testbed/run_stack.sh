#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${ROOT_DIR}"

COMPOSE_NETWORK="integration-testbed_prism_net"
KEYSTORE_DIR="${ROOT_DIR}/sros2/keystore"
BUILD_LOG="$(mktemp -t run_stack_build.XXXXXX.log)"

TARGET="browser"
MODE="rebuild"
SECURED=0
RUN_TESTS=0

cleanup() {
  rm -f "${BUILD_LOG}"
}
trap cleanup EXIT

usage() {
  cat <<'EOF'
Usage: ./run_stack.sh [options]

Targets:
  --target browser   Start zenohd, mock-stack, adapter-node, and viz-web.
  --target rerun     Start zenohd, mock-stack, adapter-node, and viz-rerun.
  --target testbed   Start zenohd, mock-stack, adapter-node, and zenoh-cli.
  --target all       Start zenohd, mock-stack, adapter-node, zenoh-cli, viz-web, and viz-rerun.

Modes:
  --start-only       Skip teardown and rebuild. Start the selected services only.
  --stop-only        Stop and remove the selected compose stack, then exit.
  --build-only       Rebuild the selected images, then exit.
  --test             Run `python3 -m pytest tests/` after the stack is ready.

Security:
  --secured          Use docker-compose.override.yml and generate the SROS2 keystore if needed.
  --unsecured        Use docker-compose.yml only. This is the default.

Other:
  -h, --help         Show this help text.

Examples:
  ./run_stack.sh
  ./run_stack.sh --target all
  ./run_stack.sh --target rerun
  ./run_stack.sh --target testbed --test
  ./run_stack.sh --secured --test
  ./run_stack.sh --start-only --target browser
  ./run_stack.sh --stop-only --secured

Builder defaults:
  The script exports COMPOSE_BAKE=false and DOCKER_BUILDKIT=1 unless you set them
  explicitly in the environment. This is the known-good combination for this repo:
  Bake disabled, BuildKit enabled.
EOF
}

while (($# > 0)); do
  case "$1" in
    --target)
      shift
      if (($# == 0)); then
        echo "Missing value for --target" >&2
        usage >&2
        exit 1
      fi
      TARGET="$1"
      ;;
    --secured)
      SECURED=1
      ;;
    --unsecured)
      SECURED=0
      ;;
    --start-only)
      MODE="start_only"
      ;;
    --stop-only)
      MODE="stop_only"
      ;;
    --build-only)
      MODE="build_only"
      ;;
    --test)
      RUN_TESTS=1
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if [[ "${TARGET}" != "browser" && "${TARGET}" != "rerun" && "${TARGET}" != "testbed" && "${TARGET}" != "all" ]]; then
  echo "Unsupported target '${TARGET}'. Expected: browser, rerun, testbed, or all." >&2
  exit 1
fi

if [[ "${RUN_TESTS}" == "1" && "${TARGET}" == "browser" ]]; then
  TARGET="all"
fi

export COMPOSE_BAKE="${COMPOSE_BAKE:-false}"
export DOCKER_BUILDKIT="${DOCKER_BUILDKIT:-1}"

if [[ "${DOCKER_BUILDKIT}" == "0" ]]; then
  cat >&2 <<'EOF'
run_stack.sh requires BuildKit-enabled compose builds because this repo uses
compose additional_contexts for service-to-service image dependencies.
Unset DOCKER_BUILDKIT or set DOCKER_BUILDKIT=1.
EOF
  exit 1
fi

compose_cmd() {
  if [[ "${SECURED}" == "1" ]]; then
    docker compose "$@"
  else
    docker compose -f docker-compose.yml "$@"
  fi
}

mode_label() {
  if [[ "${SECURED}" == "1" ]]; then
    echo "secured"
  else
    echo "unsecured"
  fi
}

target_build_services() {
  case "${TARGET}" in
    browser)
      printf '%s\n' ros2-base zenohd mock-stack adapter-node viz-web
      ;;
    rerun)
      printf '%s\n' ros2-base zenohd mock-stack adapter-node viz-rerun
      ;;
    testbed)
      printf '%s\n' ros2-base zenohd mock-stack adapter-node zenoh-cli
      ;;
    all)
      printf '%s\n' ros2-base zenohd mock-stack adapter-node zenoh-cli viz-web viz-rerun
      ;;
  esac
}

target_start_services() {
  case "${TARGET}" in
    browser)
      printf '%s\n' zenohd mock-stack adapter-node viz-web
      ;;
    rerun)
      printf '%s\n' zenohd mock-stack adapter-node viz-rerun
      ;;
    testbed)
      printf '%s\n' zenohd mock-stack adapter-node zenoh-cli
      ;;
    all)
      printf '%s\n' zenohd mock-stack adapter-node zenoh-cli viz-web viz-rerun
      ;;
  esac
}

wait_for_service() {
  local service="$1"
  local mode="$2"
  local timeout_secs="${3:-180}"
  local deadline=$((SECONDS + timeout_secs))

  while ((SECONDS < deadline)); do
    local container_id
    container_id="$(compose_cmd ps -q "${service}")"
    if [[ -z "${container_id}" ]]; then
      sleep 1
      continue
    fi

    local state
    case "${mode}" in
      healthy)
        state="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${container_id}")"
        ;;
      running)
        state="$(docker inspect -f '{{.State.Status}}' "${container_id}")"
        ;;
      exited)
        state="$(docker inspect -f '{{.State.Status}}' "${container_id}")"
        ;;
      *)
        echo "Unsupported wait mode '${mode}' for service '${service}'" >&2
        exit 1
        ;;
    esac

    if [[ "${state}" == "${mode}" ]]; then
      return 0
    fi

    sleep 1
  done

  echo "Timed out waiting for service '${service}' to become '${mode}'." >&2
  compose_cmd ps >&2 || true
  exit 1
}

service_wait_mode() {
  local service="$1"
  local preferred_mode="$2"
  local container_id

  container_id="$(compose_cmd ps -q "${service}")"
  if [[ -z "${container_id}" ]]; then
    echo "${preferred_mode}"
    return
  fi

  if [[ "${preferred_mode}" == "healthy" ]]; then
    local healthcheck_state
    healthcheck_state="$(docker inspect -f '{{if .Config.Healthcheck}}present{{else}}missing{{end}}' "${container_id}")"
    if [[ "${healthcheck_state}" == "missing" ]]; then
      echo "running"
      return
    fi
  fi

  echo "${preferred_mode}"
}

assert_network_gone_or_unused() {
  local network_name="$1"

  if ! docker network inspect "${network_name}" >/dev/null 2>&1; then
    return 0
  fi

  local attached
  attached="$(docker network inspect "${network_name}" \
    --format '{{range $id, $container := .Containers}}{{println $container.Name}}{{end}}')"

  if [[ -n "${attached//[$'\t\r\n ']}" ]]; then
    echo "Network '${network_name}' is still in use after 'docker compose down -v'." >&2
    echo "Attached containers:" >&2
    echo "${attached}" >&2
    exit 1
  fi

  if ! docker network rm "${network_name}" >/dev/null 2>&1; then
    echo "Network '${network_name}' still exists and could not be removed." >&2
    exit 1
  fi
}

print_build_failure_hint() {
  echo >&2
  echo "[run_stack] Build failed." >&2

  if command -v rg >/dev/null 2>&1 &&
    rg -q "Temporary failure resolving|Could not resolve|Name or service not known|failed to fetch|Ign:.*InRelease|Err:.*Temporary failure" "${BUILD_LOG}"; then
    cat >&2 <<'EOF'
[run_stack] The failure looks like a DNS or package mirror connectivity problem, not a testbed code problem.

Suggested recovery:
  1. Retry the same command once.
  2. Check host DNS:
       getent hosts packages.ros.org
       getent hosts archive.ubuntu.com
       getent hosts deb.debian.org
  3. Check Docker DNS:
       docker run --rm alpine:3.20 nslookup packages.ros.org
  4. If Docker DNS is broken, restart Docker:
       sudo systemctl restart docker
  5. Then rerun the stack command.
EOF
    return
  fi

  echo "[run_stack] See the build log above for the failing image step." >&2
}

ensure_secured_prereqs() {
  if [[ "${SECURED}" != "1" ]]; then
    return
  fi
  if [[ -d "${KEYSTORE_DIR}" ]]; then
    return
  fi

  echo "[run_stack] Generating SROS2 keystore for secured mode..."
  ./sros2/generate_keystore.sh
}

rebuild_images() {
  echo "[run_stack] Rebuilding $(mode_label) '${TARGET}' images..."
  : > "${BUILD_LOG}"

  local service
  while IFS= read -r service; do
    [[ -z "${service}" ]] && continue
    echo "[run_stack] Building ${service}..."
    if ! compose_cmd --progress=plain build "${service}" 2>&1 | tee -a "${BUILD_LOG}"; then
      print_build_failure_hint
      exit 1
    fi
  done < <(target_build_services)
}

start_stack() {
  local services=()
  local service
  while IFS= read -r service; do
    [[ -z "${service}" ]] && continue
    services+=("${service}")
  done < <(target_start_services)

  echo "[run_stack] Starting $(mode_label) '${TARGET}' stack..."
  compose_cmd up -d "${services[@]}"

  echo "[run_stack] Waiting for services to become ready..."
  wait_for_service zenohd "$(service_wait_mode zenohd healthy)" 180
  wait_for_service mock-stack running 180
  wait_for_service adapter-node "$(service_wait_mode adapter-node healthy)" 180

  case "${TARGET}" in
    browser)
      wait_for_service viz-web "$(service_wait_mode viz-web healthy)" 180
      ;;
    rerun)
      wait_for_service viz-rerun "$(service_wait_mode viz-rerun healthy)" 180
      ;;
    testbed)
      wait_for_service zenoh-cli running 180
      ;;
    all)
      wait_for_service zenoh-cli running 180
      wait_for_service viz-web "$(service_wait_mode viz-web healthy)" 180
      wait_for_service viz-rerun "$(service_wait_mode viz-rerun healthy)" 180
      ;;
  esac
}

stop_stack() {
  echo "[run_stack] Stopping $(mode_label) stack..."
  compose_cmd down -v
  assert_network_gone_or_unused "${COMPOSE_NETWORK}"
}

print_browser_urls() {
  if [[ "${TARGET}" == "browser" || "${TARGET}" == "all" ]]; then
    echo
    echo "[run_stack] Browser URL:"
    echo "http://localhost:8080/?zenoh=ws://127.0.0.1:10000"
    echo
    echo "[run_stack] Optional trace URL:"
    echo "http://localhost:8080/?zenoh=ws://127.0.0.1:10000&trace=1"
  fi

  if [[ "${TARGET}" == "rerun" || "${TARGET}" == "all" ]]; then
    echo
    echo "[run_stack] Rerun browser URL:"
    echo "http://localhost:8081/?zenoh=ws://127.0.0.1:10000"
    echo
    echo "[run_stack] Rerun trace URL:"
    echo "http://localhost:8081/?zenoh=ws://127.0.0.1:10000&trace=1"
  fi
}

run_pytest() {
  echo "[run_stack] Running $(mode_label) integration tests..."
  if [[ "${SECURED}" == "1" ]]; then
    PRISM_ENABLE_SROS2=1 python3 -m pytest tests/
  else
    python3 -m pytest tests/
  fi
}

main() {
  ensure_secured_prereqs

  case "${MODE}" in
    rebuild)
      stop_stack
      rebuild_images
      start_stack
      ;;
    start_only)
      echo "[run_stack] Start-only mode: using existing images and containers."
      start_stack
      ;;
    stop_only)
      stop_stack
      echo "[run_stack] Stack has been stopped."
      exit 0
      ;;
    build_only)
      stop_stack
      rebuild_images
      echo "[run_stack] Build completed."
      exit 0
      ;;
    *)
      echo "Unsupported mode '${MODE}'." >&2
      exit 1
      ;;
  esac

  print_browser_urls

  if [[ "${RUN_TESTS}" == "1" ]]; then
    run_pytest
  else
    echo
    echo "[run_stack] Stack is ready."
  fi
}

main "$@"
