#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${ROOT_DIR}"

SERVICES_TO_BUILD=(
  zenohd
  mock-stack
  adapter-node
  viz-web
)

SERVICES_TO_START=(
  zenohd
  mock-stack
  adapter-node
  viz-web
)

COMPOSE_NETWORK="integration-testbed_prism_net"
BUILD_LOG="$(mktemp -t run_viz_web_build.XXXXXX.log)"

cleanup() {
  rm -f "${BUILD_LOG}"
}
trap cleanup EXIT

wait_for_service() {
  local service="$1"
  local mode="$2"
  local timeout_secs="${3:-120}"
  local deadline=$((SECONDS + timeout_secs))

  while (( SECONDS < deadline )); do
    local container_id
    container_id="$(docker compose ps -q "${service}")"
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
  docker compose ps >&2 || true
  exit 1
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

    local answer
    read -r -p "Force stop and remove these containers? [y/N] " answer
    if [[ ! "${answer}" =~ ^[Yy]$ ]]; then
      echo "Aborting so you can inspect the attached containers first." >&2
      exit 1
    fi

    while IFS= read -r container_name; do
      [[ -z "${container_name}" ]] && continue
      echo "[viz-web] Forcing removal of container '${container_name}'..." >&2
      docker rm -f "${container_name}" >/dev/null
    done <<< "${attached}"
  fi

  if ! docker network rm "${network_name}" >/dev/null 2>&1; then
    echo "Network '${network_name}' still exists and could not be removed." >&2
    exit 1
  fi
}

print_build_failure_hint() {
  echo >&2
  echo "[viz-web] Build failed." >&2

  if rg -q "Temporary failure resolving|Could not resolve|Name or service not known|failed to fetch|Ign:.*InRelease|Err:.*Temporary failure" "${BUILD_LOG}"; then
    cat >&2 <<'EOF'
[viz-web] The failure looks like a DNS or package mirror connectivity problem, not a viz-web code problem.

Suggested recovery:
  1. Retry the script once.
  2. Check host DNS:
       getent hosts packages.ros.org
       getent hosts archive.ubuntu.com
       getent hosts deb.debian.org
  3. Check Docker DNS:
       docker run --rm alpine:3.20 nslookup packages.ros.org
  4. If Docker DNS is broken, restart Docker:
       sudo systemctl restart docker
  5. Then rerun:
       ./run_viz_web.sh

If the host resolves names but Docker does not, configure Docker daemon DNS explicitly.
EOF
    return
  fi

  echo "[viz-web] See the build log above for the failing image step." >&2
}

rebuild_images() {
  echo "[viz-web] Rebuilding fresh images..."
  : > "${BUILD_LOG}"

  if docker compose build "${SERVICES_TO_BUILD[@]}" 2>&1 | tee "${BUILD_LOG}"; then
    return 0
  fi

  print_build_failure_hint
  exit 1
}

echo "[viz-web] Stopping and removing old compose state..."
docker compose down -v
assert_network_gone_or_unused "${COMPOSE_NETWORK}"

rebuild_images

echo "[viz-web] Starting fresh stack..."
docker compose up -d "${SERVICES_TO_START[@]}"

echo "[viz-web] Waiting for services to become ready..."
wait_for_service zenohd healthy 180
wait_for_service mock-stack running 180
wait_for_service adapter-node healthy 180
wait_for_service viz-web running 180

echo
echo "[viz-web] Stack is ready."
echo "[viz-web] Open this URL in your browser:"
echo "http://localhost:8080/?zenoh=ws://127.0.0.1:10000"
echo
echo "[viz-web] Optional trace URL:"
echo "http://localhost:8080/?zenoh=ws://127.0.0.1:10000&trace=1"
