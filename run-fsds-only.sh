#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FSDS_PROJECT="${FSDS_PROJECT:-prism-demo-fsds}"
VISUAL_OUTPUT=0
NO_GPU=0
REBUILD_SCOPE=""
START_UNPAUSED=0
FSDS_STARTED=0

usage() {
  cat <<'EOF'
Usage: ./run-fsds-only.sh [--visual-output] [--no-gpu] [--rebuild <scope>]

Starts the FSDS simulator stack for use with a remote PRISM demo.
Run this on the remote host before starting ./run-prism-demo.sh --remote-fsds <host>
on the local machine.

Options:
  --visual-output  X11 simulator rendering (requires DISPLAY and NVIDIA GPU).
  --no-gpu         Force CPU-only headless mode.
  --start-unpaused  Start simulation running instead of paused (default: paused).
  --rebuild <scope>         Control FSDS image (re)building.
                              none:  build nothing; require existing images.
                              fsds:  rebuild FSDS images (delegates to
                                     'simulator/run-fsds.sh build-images').
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --visual-output)
      VISUAL_OUTPUT=1
      shift
      ;;
    --no-gpu)
      NO_GPU=1
      shift
      ;;
    --start-unpaused)
      START_UNPAUSED=1
      shift
      ;;
    --rebuild)
      REBUILD_SCOPE="$2"
      if [[ ! "$REBUILD_SCOPE" =~ ^(none|fsds)$ ]]; then
        echo "Error: --rebuild must be 'none' or 'fsds'" >&2
        exit 2
      fi
      shift 2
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

if [[ "${VISUAL_OUTPUT}" == "1" && "${NO_GPU}" == "1" ]]; then
  echo "Error: --visual-output cannot be combined with --no-gpu." >&2
  exit 2
fi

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
  if [[ "${NO_GPU}" == "1" ]] || ! nvidia-smi >/dev/null 2>&1; then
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

require_fsds_images() {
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
    echo "ERROR: required FSDS images are not present:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "" >&2
    echo "Build them with:" >&2
    echo "  ./simulator/run-fsds.sh build-images" >&2
    echo "" >&2
    echo "On a fresh machine, build the packaged simulator artifact first:" >&2
    echo "  ./simulator/run-fsds.sh rebuild-all" >&2
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------

cleanup() {
  if [[ "${FSDS_STARTED}" != "1" ]]; then
    return
  fi
  echo ""
  echo "Shutting down..."
  "${FSDS_COMPOSE[@]}" down -v 2>/dev/null || true
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

cd "${ROOT_DIR}"

echo "========================================"
echo "  PRISM Demo — FSDS Only"
echo "========================================"
echo ""
echo "FSDS mode:    $([[ "${VISUAL_OUTPUT}" == "1" ]] && echo "X11 (visual)" || echo "headless")"
echo "FSDS project: ${FSDS_PROJECT}"
echo ""

export FSDS_NETWORK="${FSDS_NETWORK:-fsds-net}"

case "${REBUILD_SCOPE}" in
  fsds)
    echo "Rebuilding FSDS images (incremental, via run-fsds.sh build-images)..."
    "${ROOT_DIR}/simulator/run-fsds.sh" build-images
    ;;
  none)
    : # skip require_fsds_images
    ;;
  *)
    require_fsds_images
    ;;
esac

echo "Starting FSDS simulator stack..."
FSDS_STARTED=1
"${FSDS_COMPOSE[@]}" up -d

echo "Waiting for FSDS services..."
wait_for_service_container "${FSDS_PROJECT}" "fsds-control" || exit 1
wait_for_service_container "${FSDS_PROJECT}" "fsds-bridge" || exit 1

sleep 3

if [[ "${START_UNPAUSED}" != "1" ]]; then
  # --- Pause simulation ---
  echo ""
  echo "Pausing simulation (resume from frontend)..."
  CONTROL_CONTAINER="$(container_for_service "${FSDS_PROJECT}" "fsds-control")"
  if [[ -n "${CONTROL_CONTAINER}" ]]; then
    echo -n "  Waiting for pause_simulation service "
    deadline=$((SECONDS + 60))
    while [[ "${SECONDS}" -lt "${deadline}" ]]; do
      if docker exec "${CONTROL_CONTAINER}" bash -lc \
        "source /opt/ros/\${ROS_DISTRO:-kilted}/setup.bash && \
         source /opt/fsds/ros_ws/install/setup.bash && \
         ros2 service list 2>/dev/null | grep -q '/fsds/prism/pause_simulation'" \
        >/dev/null 2>&1; then
        echo " found"
        if docker exec "${CONTROL_CONTAINER}" bash -lc \
          "source /opt/ros/\${ROS_DISTRO:-kilted}/setup.bash && \
           source /opt/fsds/ros_ws/install/setup.bash && \
           timeout 10 ros2 service call /fsds/prism/pause_simulation sim_control/srv/PauseSimulation '{pause: true}'" \
          >/dev/null 2>&1; then
          echo "  Simulation paused."
          break
        else
          echo "  Warning: service call failed." >&2
          break
        fi
      fi
      sleep 2
      echo -n "."
    done
    if [[ "${SECONDS}" -ge "${deadline}" ]]; then
      echo " timed out" >&2
    fi
  fi
else
  echo ""
  echo "Simulation running (--start-unpaused)."
fi

echo ""
echo "========================================"
echo "  FSDS stack ready!"
echo "  Zenoh router:  tcp/$(hostname -I | awk '{print $1}'):7447"
echo "  RPC bridge:    tcp/$(hostname -I | awk '{print $1}'):41451"
echo "  Press Ctrl+C to stop."
echo "========================================"
echo ""

while true; do sleep 1; done


