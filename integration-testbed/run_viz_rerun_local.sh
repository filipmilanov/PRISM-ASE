#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.yml"

export COMPOSE_BAKE="${COMPOSE_BAKE:-false}"
export DOCKER_BUILDKIT="${DOCKER_BUILDKIT:-1}"

if [[ "${DOCKER_BUILDKIT}" == "0" ]]; then
  cat >&2 <<'EOF'
run_viz_rerun_local.sh requires BuildKit-enabled compose builds because this repo uses
compose additional_contexts for service-to-service image dependencies.
Unset DOCKER_BUILDKIT or set DOCKER_BUILDKIT=1.
EOF
  exit 1
fi

compose_cmd() {
  docker compose -f "${COMPOSE_FILE}" "$@"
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

echo "[run_viz_rerun_local] Starting backend compose services..."
compose_cmd down -v --remove-orphans >/dev/null 2>&1 || true
compose_cmd up -d --build zenohd mock-stack adapter-node

echo "[run_viz_rerun_local] Waiting for backend services to become ready..."
wait_for_service zenohd healthy 180
wait_for_service mock-stack running 180
wait_for_service adapter-node healthy 180

echo
echo "[run_viz_rerun_local] Backend is ready."
echo "[run_viz_rerun_local] Launching viz-rerun locally from ${ROOT_DIR}/viz-rerun ..."
echo

cd "${ROOT_DIR}/viz-rerun"
exec npm run dev
