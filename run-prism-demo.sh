#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FSDS_PROJECT="${FSDS_PROJECT:-prism-demo-fsds}"
DV_PROJECT="${DV_PROJECT:-prism-demo-dv}"

VISUAL_OUTPUT=0
NO_GPU=0
REBUILD_SCOPE=""
FORCE_KEYSTORE=0
START_UNPAUSED=0
FRONTEND_MODE="local"
REMOTE_FSDS=""

usage() {
  cat <<'EOF'
Usage: ./run-prism-demo.sh [--visual-output] [--no-gpu] [--rebuild <scope>] [--force-generate-keystore] [--frontend <mode>] [--remote-fsds <host>]

Starts the full PRISM demo: FSDS simulator, ROS2 DV stack, and frontend dev server.

Options:
  --visual-output           X11 simulator rendering (requires DISPLAY and NVIDIA GPU).
  --no-gpu                  Force CPU-only headless mode (ignored if --remote-fsds is used).
  --rebuild <scope>         Control image (re)building. Default (flag omitted) does an
                            incremental DV stack build and leaves FSDS images as-is.
                              dv:   clean rebuild of the DV stack (compose build --no-cache;
                                    ccache/build caches persist, so compiles stay fast).
                              all:  clean DV rebuild AND rebuild FSDS images (delegates to
                                    'simulator/run-fsds.sh build-images', incremental).
                              none: build nothing; require existing images.
  --force-generate-keystore Force regeneration of the SROS2 keystore (deletes existing).
  --start-unpaused          Start simulation running instead of paused (default: paused).
                            Ignored when --remote-fsds is used.
  --frontend <mode>         Frontend mode: 'local' (default), 'container', or 'none'.
                              local:     Run Vite dev server on the host.
                              container: Run Vite in a Docker container on prism-net.
                              none:      Skip frontend entirely.
  --remote-fsds <host>      Run FSDS on a remote host.
                            The DV stack and frontend still run locally.
                            FSDS must already be running on the remote host
                            (ports 7447 and 41451 must be reachable).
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
    --rebuild)
      REBUILD_SCOPE="$2"
      if [[ ! "$REBUILD_SCOPE" =~ ^(dv|all|none)$ ]]; then
        echo "Error: --rebuild must be 'dv', 'all', or 'none'" >&2
        exit 2
      fi
      shift 2
      ;;
    --force-generate-keystore)
      FORCE_KEYSTORE=1
      shift
      ;;
    --start-unpaused)
      START_UNPAUSED=1
      shift
      ;;
    --frontend)
      FRONTEND_MODE="$2"
      if [[ ! "$FRONTEND_MODE" =~ ^(local|container|none)$ ]]; then
        echo "Error: --frontend must be 'local', 'container', or 'none'" >&2
        exit 2
      fi
      shift 2
      ;;
    --remote-fsds)
      REMOTE_FSDS="$2"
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

# Map --rebuild scope to build flags:
BUILD_DV=1
BUILD_FSDS=0
CLEAN_BUILD=0
case "${REBUILD_SCOPE}" in
  none) BUILD_DV=0 ;;
  dv)   CLEAN_BUILD=1 ;;
  all)  CLEAN_BUILD=1; BUILD_FSDS=1 ;;
  "")   : ;;  # default: incremental DV build
esac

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

DV_COMPOSE=(
  docker compose
  -p "${DV_PROJECT}"
  -f "${ROOT_DIR}/ros2-dv-stack/docker-compose.yml"
)

DV_IMAGE="dv-stack/dv-path-follower:local"
DV_REQUIRED_IMAGES=(
  dv-stack/zenoh-remote-api:local
  dv-stack/dv-path-follower:local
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

print_network_info() {
  local net="${PRISM_NETWORK:-prism-net}"
  if ! docker network inspect "${net}" >/dev/null 2>&1; then
    return
  fi
  echo "  Network (${net}):"
  docker inspect "${net}" --format '{{range .Containers}}{{printf "    %-30s %s\n" .Name .IPv4Address}}{{end}}' 2>/dev/null
}

generate_remote_configs() {
  REMOTE_CONFIG_DIR="$(mktemp -d)"
  # Zenoh remote-api config: replace zenoh-router with remote host
  sed "s/zenoh-router/${REMOTE_FSDS}/g" \
    "${ROOT_DIR}/ros2-dv-stack/config/zenoh-remote-api.json5" \
    > "${REMOTE_CONFIG_DIR}/zenoh-remote-api.json5"
  # Zenoh session config for dv-path-follower — written into the existing
  # config directory so the existing ro mount makes it visible in the container.
  ZENOH_CONFIG_DIR="${ROOT_DIR}/simulator/fsds/config/zenoh"
  printf '{\n  mode: "client",\n  connect: {\n    endpoints: ["tcp/%s:7447"]\n  }\n}\n' \
    "${REMOTE_FSDS}" > "${ZENOH_CONFIG_DIR}/session.remote.json5"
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

require_dv_images() {
  local missing=()
  local image
  for image in "${DV_REQUIRED_IMAGES[@]}"; do
    if ! docker image inspect "${image}" >/dev/null 2>&1; then
      missing+=("${image}")
    fi
  done

  if [[ "${#missing[@]}" -gt 0 ]]; then
    echo "ERROR: required DV stack images are not present:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "" >&2
    echo "Build them by running with '--rebuild dv' (or omit --rebuild for incremental), or explicitly with:" >&2
    echo "  docker compose -p ${DV_PROJECT} -f ${ROOT_DIR}/ros2-dv-stack/docker-compose.yml build" >&2
    exit 1
  fi
}

build_dv_images() {
  if [[ "${BUILD_DV}" != "1" ]]; then
    return
  fi
  if [[ "${CLEAN_BUILD}" == "1" ]]; then
    echo "Building DV stack images (clean, --no-cache)..."
    "${DV_COMPOSE[@]}" build --no-cache
  else
    echo "Building DV stack images..."
    "${DV_COMPOSE[@]}" build
  fi
}

# ---------------------------------------------------------------------------
# Cleanup
# ---------------------------------------------------------------------------

FRONTEND_PID=""
REMOTE_CONFIG_DIR=""
DV_STARTED=0
FSDS_STARTED=0
NETWORK_CREATED=0

cleanup() {
  if [[ -z "${FRONTEND_PID}" && "${DV_STARTED}" != "1" && "${FSDS_STARTED}" != "1" && "${NETWORK_CREATED}" != "1" && -z "${REMOTE_CONFIG_DIR}" ]]; then
    return
  fi

  echo ""
  echo "Shutting down..."

  if [[ -n "${FRONTEND_PID}" ]]; then
    kill "${FRONTEND_PID}" 2>/dev/null || true
    wait "${FRONTEND_PID}" 2>/dev/null || true
  fi

  if [[ "${FRONTEND_MODE}" == "container" && "${DV_STARTED}" == "1" ]]; then
    "${DV_COMPOSE[@]}" \
      -f "${ROOT_DIR}/ros2-dv-stack/compose/docker-compose.frontend.yml" \
      down -v 2>/dev/null || true
  fi

  if [[ "${DV_STARTED}" == "1" ]]; then
    "${DV_COMPOSE[@]}" down -v 2>/dev/null || true
  fi

  if [[ "${FSDS_STARTED}" == "1" ]]; then
    "${FSDS_COMPOSE[@]}" down -v 2>/dev/null || true
  elif [[ "${NETWORK_CREATED}" == "1" ]]; then
    # In remote mode we created the network manually; DV/frontend won't
    # remove it because they declare it external.
    docker network rm "${PRISM_NETWORK:-prism-net}" 2>/dev/null || true
  fi

  if [[ -n "${REMOTE_CONFIG_DIR}" && -d "${REMOTE_CONFIG_DIR}" ]]; then
    rm -rf "${REMOTE_CONFIG_DIR}"
  fi
  if [[ -n "${REMOTE_FSDS}" ]]; then
    rm -f "${ROOT_DIR}/simulator/fsds/config/zenoh/session.remote.json5"
  fi
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

cd "${ROOT_DIR}"

PRISM_NETWORK="${PRISM_NETWORK:-prism-net}"
export FSDS_NETWORK="${PRISM_NETWORK}"

echo "========================================"
echo "  PRISM Demo"
echo "========================================"
echo ""
if [[ -n "${REMOTE_FSDS}" ]]; then
  echo "FSDS host:    ${REMOTE_FSDS} (remote)"
else
  echo "FSDS mode:   $([[ "${VISUAL_OUTPUT}" == "1" ]] && echo "X11 (visual)" || echo "headless")"
fi
echo "FSDS project: ${FSDS_PROJECT}"
echo "DV project:   ${DV_PROJECT}"
echo ""

if [[ -z "${REMOTE_FSDS}" ]]; then
  if [[ "${BUILD_FSDS}" == "1" ]]; then
    echo "Rebuilding FSDS images (incremental, via run-fsds.sh build-images)..."
    "${ROOT_DIR}/simulator/run-fsds.sh" build-images
  fi
  require_fsds_images
fi

if [[ "${BUILD_DV}" != "1" ]]; then
  require_dv_images
fi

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

# --- FSDS stack ---
if [[ -n "${REMOTE_FSDS}" ]]; then
  echo ""
  echo "Using remote FSDS at ${REMOTE_FSDS} (skipping local FSDS startup)..."
  generate_remote_configs
  export PRISM_REMOTE_FSDS_HOST="${REMOTE_FSDS}"
  export PRISM_REMOTE_ZENOH_API_CONFIG="${REMOTE_CONFIG_DIR}/zenoh-remote-api.json5"

  # FSDS compose normally creates the network; in remote mode we create it here
  # so the DV stack and optional frontend container can join it.
  if ! docker network inspect "${PRISM_NETWORK}" >/dev/null 2>&1; then
    docker network create "${PRISM_NETWORK}"
    NETWORK_CREATED=1
  fi

  DV_COMPOSE+=(
    -f "${ROOT_DIR}/ros2-dv-stack/compose/docker-compose.remote-fsds.yml"
  )

  # --- Build DV images ---
  build_dv_images
else
  # --- Build DV images ---
  build_dv_images

  echo ""
  echo "Starting FSDS simulator stack..."
  FSDS_STARTED=1
  "${FSDS_COMPOSE[@]}" up -d

  echo "Waiting for FSDS services..."
  wait_for_service_container "${FSDS_PROJECT}" "fsds-control" || exit 1
  wait_for_service_container "${FSDS_PROJECT}" "fsds-bridge" || exit 1

  # Give the bridge a moment to fully initialise ROS2 topics
  sleep 3

  if [[ "${START_UNPAUSED}" != "1" ]]; then
    # --- Pause simulation ---
    echo ""
    echo "Pausing simulation (resume from frontend)..."
    CONTROL_CONTAINER="$(container_for_service "${FSDS_PROJECT}" "fsds-control")"
    if [[ -n "${CONTROL_CONTAINER}" ]]; then
      # Wait for the service to be discoverable before calling it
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
fi

# --- DV stack ---
echo ""
echo "Starting ROS2 DV stack..."
DV_STARTED=1
"${DV_COMPOSE[@]}" up -d

echo "Waiting for DV services..."
wait_for_service_container "${DV_PROJECT}" "zenoh-remote-api" || exit 1
wait_for_service_container "${DV_PROJECT}" "dv-raceline-optimizer" || exit 1

# --- Network info ---
echo ""
echo "Container addresses:"
print_network_info

# --- Frontend ---
case "${FRONTEND_MODE}" in
  local)
    cd "${ROOT_DIR}/frontend"
    # node_modules/.package-lock.json is written by `npm ci` and reflects the
    # last installed state. If it is missing or older than package-lock.json,
    # the dependency tree is stale and needs a fresh install.
    if [[ ! -f "node_modules/.package-lock.json" ]] || \
       [[ "package-lock.json" -nt "node_modules/.package-lock.json" ]]; then
      echo ""
      echo "Installing frontend npm dependencies..."
      npm ci
    else
      echo ""
      echo "Frontend dependencies up to date, skipping install."
    fi

    # Ensure compiled artifacts (WASM encoder, Rerun blueprint) are up-to-date
    bash "${ROOT_DIR}/frontend/scripts/ensure-artifacts.sh"

    echo ""
    echo "Starting frontend dev server..."
    echo ""
    echo "========================================"
    echo "  Demo ready!"
    echo "  Open:          http://localhost:5173"
    echo "  Zenoh router:  ws://localhost:10000"
    echo "  Press Ctrl+C to stop."
    echo "========================================"
    echo ""

    npm run dev &
    FRONTEND_PID=$!

    wait "${FRONTEND_PID}"
    ;;
  container)
    # Resolve the best Zenoh WebSocket URL for the browser.
    # Prefer the zenoh-remote-api bridge IP if directly reachable (Linux),
    # fall back to localhost (published port, works everywhere).
    ZENOH_CID="$(container_for_service "${DV_PROJECT}" "zenoh-remote-api")"
    ZENOH_WS_URL="ws://localhost:10000"
    if [[ -n "${ZENOH_CID}" ]]; then
      ZENOH_IP="$(docker inspect --format '{{range .NetworkSettings.Networks}}{{if ne .IPAddress ""}}{{.IPAddress}}{{end}}{{end}}' "${ZENOH_CID}" 2>/dev/null)"
      if [[ -n "${ZENOH_IP}" ]] && nc -z -w 2 "${ZENOH_IP}" 10000 2>/dev/null; then
        ZENOH_WS_URL="ws://${ZENOH_IP}:10000"
      fi
    fi
    export ZENOH_WS_URL

    echo ""
    echo "Building and starting frontend container..."
    "${DV_COMPOSE[@]}" \
      -f "${ROOT_DIR}/ros2-dv-stack/compose/docker-compose.frontend.yml" \
      up -d --build frontend

    echo "Waiting for frontend dev server..."
    until curl -fsS http://localhost:5173 >/dev/null 2>&1; do
      sleep 1
    done

    # Check if the container's bridge IP is directly reachable from the host
    FRONTEND_CID="$(container_for_service "${DV_PROJECT}" "frontend")"
    FRONTEND_IP=""
    if [[ -n "${FRONTEND_CID}" ]]; then
      FRONTEND_IP="$(docker inspect --format '{{range .NetworkSettings.Networks}}{{if ne .IPAddress ""}}{{.IPAddress}}{{end}}{{end}}' "${FRONTEND_CID}" 2>/dev/null)"
    fi
    FRONTEND_URL="http://localhost:5173"
    if [[ -n "${FRONTEND_IP}" ]] && curl -fsS --connect-timeout 2 "http://${FRONTEND_IP}:5173" >/dev/null 2>&1; then
      FRONTEND_URL="http://${FRONTEND_IP}:5173 (or http://localhost:5173)"
    fi

    echo ""
    echo "========================================"
    echo "  Demo ready!"
    echo "  Open:          ${FRONTEND_URL}"
    echo "  Zenoh router:  ${ZENOH_WS_URL}"
    echo "  Press Ctrl+C to stop."
    echo "========================================"
    echo ""

    # Wait forever until Ctrl+C
    while true; do sleep 1; done
    ;;
  none)
    echo ""
    echo "========================================"
    echo "  Demo ready (headless)!"
    if [[ -n "${REMOTE_FSDS}" ]]; then
      echo "  FSDS host:    ${REMOTE_FSDS} (remote)"
    else
      echo "  FSDS and DV stacks are running."
    fi
    echo "  Press Ctrl+C to stop."
    echo "========================================"
    echo ""
    # Wait forever until Ctrl+C
    while true; do sleep 1; done
    ;;
esac
