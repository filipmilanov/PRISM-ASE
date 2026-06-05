#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FSDS_PROJECT="${FSDS_PROJECT:-prism-demo-fsds}"
DV_PROJECT="${DV_PROJECT:-prism-demo-dv}"

VISUAL_OUTPUT=0
SKIP_BUILD=0
FORCE_KEYSTORE=0

usage() {
  cat <<'EOF'
Usage: ./run-prism-demo.sh [--visual-output] [--skip-building-images] [--force-generate-keystore]

Starts the full PRISM demo: FSDS simulator, ROS2 DV stack, and frontend dev server.

Options:
  --visual-output           X11 simulator rendering (requires DISPLAY and NVIDIA GPU).
  --skip-building-images    Skip building DV stack Docker images.
  --force-generate-keystore Force regeneration of the SROS2 keystore (deletes existing).
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --visual-output)
      VISUAL_OUTPUT=1
      shift
      ;;
    --skip-building-images)
      SKIP_BUILD=1
      shift
      ;;
    --force-generate-keystore)
      FORCE_KEYSTORE=1
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

# ---------------------------------------------------------------------------
# Compose file assembly
# ---------------------------------------------------------------------------

FSDS_PROFILES=(--profile headless)
FSDS_COMPOSE_FILES=(
  -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.yml"
  -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.headless.yml"
)

if [[ "${VISUAL_OUTPUT}" == "1" ]]; then
  if [[ -z "${DISPLAY:-}" ]]; then
    echo "Error: --visual-output requires DISPLAY to be set." >&2
    exit 2
  fi
  xhost +SI:localuser:root >/dev/null 2>&1 || true
  FSDS_PROFILES=(--profile x11)
  FSDS_COMPOSE_FILES=(
    -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.yml"
    -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.x11.yml"
  )
else
  # Auto-detect no GPU for headless mode
  if ! nvidia-smi >/dev/null 2>&1; then
    FSDS_COMPOSE_FILES+=(
      -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.headless-nogpu.yml"
    )
  fi
fi

FSDS_COMPOSE=(
  docker compose
  "${FSDS_PROFILES[@]}"
  -p "${FSDS_PROJECT}"
  "${FSDS_COMPOSE_FILES[@]}"
)

DV_COMPOSE=(
  docker compose
  -p "${DV_PROJECT}"
  -f "${ROOT_DIR}/ros2-dv-stack/docker-compose.yml"
)

DV_IMAGE="dv-stack/dv-path-follower:local"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

container_for_service() {
  local project="$1"
  local service="$2"
  docker ps -q \
    --filter "label=com.docker.compose.project=${project}" \
    --filter "label=com.docker.compose.service=${service}" \
    | head -1
}

wait_for_service_container() {
  local project="$1"
  local service="$2"
  local deadline=$((SECONDS + 180))
  local container=""
  echo -n "  Waiting for ${project}/${service} "
  while [[ "${SECONDS}" -lt "${deadline}" ]]; do
    container="$(container_for_service "${project}" "${service}")"
    if [[ -n "${container}" ]]; then
      echo " ready (${container:0:12})"
      return 0
    fi
    sleep 2
    echo -n "."
  done
  echo " timed out" >&2
  return 1
}

warn_missing_images() {
  local missing=()
  for image in \
    fsds/zenoh-router:local \
    fsds/simulator-runtime:local \
    fsds/ros-bridge:local \
    fsds/sim-control:local
  do
    if ! docker image inspect "${image}" >/dev/null 2>&1; then
      missing+=("${image}")
    fi
  done

  if [[ "${#missing[@]}" -gt 0 ]]; then
    echo "Warning: required FSDS images are not present:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "Build them with: ./simulator/run-fsds.sh build-images" >&2
  fi
}

# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------

FRONTEND_PID=""

cleanup() {
  echo ""
  echo "Shutting down..."

  if [[ -n "${FRONTEND_PID}" ]]; then
    kill "${FRONTEND_PID}" 2>/dev/null || true
    wait "${FRONTEND_PID}" 2>/dev/null || true
  fi

  "${DV_COMPOSE[@]}" down -v 2>/dev/null || true
  "${FSDS_COMPOSE[@]}" down -v 2>/dev/null || true
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

cd "${ROOT_DIR}"

echo "========================================"
echo "  PRISM Demo"
echo "========================================"
echo ""
echo "FSDS mode:   $([[ "${VISUAL_OUTPUT}" == "1" ]] && echo "X11 (visual)" || echo "headless")"
echo "FSDS project: ${FSDS_PROJECT}"
echo "DV project:   ${DV_PROJECT}"
echo ""

warn_missing_images

# --- SROS2 keystore ---
if [[ "${FORCE_KEYSTORE}" == "1" ]]; then
  echo "Regenerating SROS2 keystore (forced)..."
  if docker image inspect "${DV_IMAGE}" >/dev/null 2>&1; then
    docker run --rm -v "${ROOT_DIR}:/workspace" --entrypoint bash "${DV_IMAGE}" \
      -c "rm -rf /workspace/ros2-dv-stack/sros2/keystore"
  else
    rm -rf "${ROOT_DIR}/ros2-dv-stack/sros2/keystore"
  fi
fi

if [[ ! -d "${ROOT_DIR}/ros2-dv-stack/sros2/keystore/enclaves" ]]; then
  echo "Generating SROS2 keystore..."
  "${ROOT_DIR}/ros2-dv-stack/sros2/generate_keystore.sh"
fi

# --- Build DV images ---
if [[ "${SKIP_BUILD}" != "1" ]]; then
  echo "Building DV stack images..."
  "${DV_COMPOSE[@]}" build
fi

# --- FSDS stack ---
echo ""
echo "Starting FSDS simulator stack..."
"${FSDS_COMPOSE[@]}" up -d

echo "Waiting for FSDS services..."
wait_for_service_container "${FSDS_PROJECT}" "fsds-control" || exit 1
wait_for_service_container "${FSDS_PROJECT}" "fsds-bridge" || exit 1

# Give the bridge a moment to fully initialise ROS2 topics
sleep 3

# --- Pause simulation ---
echo ""
echo "Pausing simulation (resume from frontend)..."
CONTROL_CONTAINER="$(container_for_service "${FSDS_PROJECT}" "fsds-control")"
if [[ -n "${CONTROL_CONTAINER}" ]]; then
  docker exec "${CONTROL_CONTAINER}" bash -lc \
    "source /opt/ros/\${ROS_DISTRO:-kilted}/setup.bash && \
     source /opt/fsds/ros_ws/install/setup.bash && \
     ros2 service call /fsds/prism/pause_simulation sim_control/srv/PauseSimulation '{pause: true}'" \
    >/dev/null 2>&1 && echo "  Simulation paused." || echo "  Warning: could not pause simulation." >&2
fi

# --- DV stack ---
echo ""
echo "Starting ROS2 DV stack..."
"${DV_COMPOSE[@]}" up -d

echo "Waiting for DV services..."
wait_for_service_container "${DV_PROJECT}" "zenoh-remote-api" || exit 1

# --- Frontend ---
echo ""
echo "Installing frontend npm dependencies..."
cd "${ROOT_DIR}/frontend"
npm install

  # Ensure compiled artifacts (WASM encoder, Rerun blueprint) are up-to-date
  bash "${ROOT_DIR}/frontend/scripts/ensure-artifacts.sh"

  echo ""
  echo "Starting frontend dev server..."
  echo ""
  echo "========================================"
echo "  Demo ready!"
echo "  Open: http://localhost:5173"
echo "  Press Ctrl+C to stop."
echo "========================================"
echo ""

npm run dev &
FRONTEND_PID=$!

wait "${FRONTEND_PID}"
