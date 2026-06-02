#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FSDS_PROJECT="${FSDS_PROJECT:-dv-e2e-fsds}"
DV_PROJECT="${DV_PROJECT:-dv-e2e-stack}"
X11_OVERRIDE_FILE=""
LAPS=1

usage() {
  cat <<'EOF'
Usage: ./run_e2e_path_following_test.sh [--visual-output] [--monitor] [--laps N]

Runs the FSDS path-following E2E test.

Options:
  --laps N         Number of laps to drive (default: 1).
  --visual-output  X11 simulator rendering (requires DISPLAY).
  --monitor        Launch the fsds-monitor web dashboard on port 8088.
                   Implicit with --visual-output; use alone for headless + monitor.
  --rogue-talker   Run an unauthorized ROS 2 node alongside the stack
                   to verify SROS2 access control is enforced.
EOF
}

ROGUE_TALKER=0
VISUAL_OUTPUT=0
MONITOR_MODE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --visual-output)
      VISUAL_OUTPUT=1
      shift
      ;;
    --monitor)
      MONITOR_MODE=1
      shift
      ;;
    --rogue-talker)
      ROGUE_TALKER=1
      shift
      ;;
    --laps)
      if [[ ! "${2:-}" =~ ^[1-9][0-9]*$ ]]; then
        echo "Error: --laps requires a positive integer argument." >&2
        usage >&2
        exit 2
      fi
      LAPS="$2"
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

export DV_E2E_LAPS="${LAPS}"

FSDS_PROFILES=(--profile headless)
FSDS_COMPOSE_FILES=(
  -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.yml"
  -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.headless.yml"
)

if [[ "${MONITOR_MODE}" == "1" ]]; then
  FSDS_PROFILES+=(--profile monitor)
fi

if [[ "${VISUAL_OUTPUT}" == "1" ]]; then
  if [[ -z "${DISPLAY:-}" ]]; then
    echo "Error: --visual-output requires DISPLAY to be set." >&2
    exit 2
  fi
  xhost +SI:localuser:root >/dev/null 2>&1 || true
  X11_OVERRIDE_FILE="/tmp/${FSDS_PROJECT}.x11-visual.override.yml"
  cat > "${X11_OVERRIDE_FILE}" <<'X11EOF'
services:
  fsds-simulator:
    environment:
      NVIDIA_DRIVER_CAPABILITIES: compute,utility,graphics,video,display
X11EOF
  FSDS_PROFILES=(--profile x11 --profile monitor)
  FSDS_COMPOSE_FILES=(
    -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.yml"
    -f "${ROOT_DIR}/simulator/fsds/compose/docker-compose.x11.yml"
    -f "${X11_OVERRIDE_FILE}"
  )
fi

FSDS_COMPOSE=(
  docker compose
  "${FSDS_PROFILES[@]}"
  -p "${FSDS_PROJECT}"
  "${FSDS_COMPOSE_FILES[@]}"
)

DV_COMPOSE_FILES=(
  -f "${ROOT_DIR}/ros2-dv-stack/docker-compose.yml"
  -f "${ROOT_DIR}/ros2-dv-stack/compose/dv-e2e-lap.override.yml"
  -f "${ROOT_DIR}/ros2-dv-stack/compose/dv-e2e-test.override.yml"
)

if [[ "${ROGUE_TALKER}" == "1" ]]; then
  DV_COMPOSE_FILES+=(
    -f "${ROOT_DIR}/ros2-dv-stack/compose/dv-rogue-talker.override.yml"
  )
fi

DV_COMPOSE=(
  docker compose
  -p "${DV_PROJECT}"
  "${DV_COMPOSE_FILES[@]}"
)

cleanup() {
  "${DV_COMPOSE[@]}" down -v || true
  "${FSDS_COMPOSE[@]}" down -v || true
  if [[ -n "${X11_OVERRIDE_FILE}" ]]; then
    rm -f "${X11_OVERRIDE_FILE}"
  fi
}
trap cleanup EXIT

warn_missing_fsds_images() {
  local image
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
    echo "Warning: required FSDS images are not present and this E2E script will not rebuild them:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "Build them before running this test, for example with ./simulator/run-fsds.sh build-images." >&2
  fi
}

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
  while [[ "${SECONDS}" -lt "${deadline}" ]]; do
    container="$(container_for_service "${project}" "${service}")"
    if [[ -n "${container}" ]]; then
      printf '%s\n' "${container}"
      return 0
    fi
    sleep 2
  done
  echo "Timed out waiting for ${project}/${service}" >&2
  return 1
}

source_fsds_ros='source /opt/ros/${ROS_DISTRO:-kilted}/setup.bash && source /opt/fsds/ros_ws/install/setup.bash'

load_random_e2e_track() {
  local control="$1"
  docker exec "${control}" bash -lc \
    "${source_fsds_ros} && ros2 service call /fsds/prism/load_random_track sim_control/srv/LoadRandomTrack '{\"length\": 200.0, \"width\": 5.0, \"seed\": 0}'"
}

load_random_e2e_track_with_retry() {
  local control="$1"
  local deadline=$((SECONDS + 120))
  local output=""
  while [[ "${SECONDS}" -lt "${deadline}" ]]; do
    if output="$(load_random_e2e_track "${control}" 2>&1)" && [[ "${output}" == *"success=True"* ]]; then
      printf '%s\n' "${output}"
      return 0
    fi
    sleep 2
  done
  printf '%s\n' "${output}"
  return 1
}

verify_starting_lap_precondition() {
  local bridge="$1"
  docker exec "${bridge}" bash -lc "${source_fsds_ros} && python3 - <<'PY'
import json
import math
import time

import rclpy
from fs_msgs.msg import ExtraInfo

rclpy.init()
node = rclpy.create_node('dv_e2e_start_precondition_probe')
seen = []
for topic in (
    '/fsds/prism/testing_only/extra_info',
    '/fsds/testing_only/extra_info',
):
    node.create_subscription(
        ExtraInfo,
        topic,
        lambda msg: seen.append(msg),
        10,
    )

deadline = time.time() + 20.0
while time.time() < deadline and not seen:
    rclpy.spin_once(node, timeout_sec=0.1)

if not seen:
    raise SystemExit('FAIL: no extra_info sample received on either bridged topic')

latest = seen[-1]
completed_laps = math.floor(latest.laps)
diag = {
    'completed_laps': completed_laps,
    'lap_progress': latest.laps - completed_laps,
    'doo_counter': latest.doo_counter,
    'raw_laps': latest.laps,
}
if completed_laps != -1:
    raise SystemExit(f'FAIL: expected completed_laps=-1 before DV start -- {json.dumps(diag)}')
if latest.doo_counter != 0:
    raise SystemExit(f'FAIL: expected doo_counter=0 before DV start -- {json.dumps(diag)}')

print(json.dumps(diag))
rclpy.shutdown()
PY"
}

cd "${ROOT_DIR}"

warn_missing_fsds_images

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  "${DV_COMPOSE[@]}" build
fi

if [[ ! -d "${ROOT_DIR}/ros2-dv-stack/sros2/keystore/enclaves" ]]; then
  "${ROOT_DIR}/ros2-dv-stack/sros2/generate_keystore.sh"
fi

"${FSDS_COMPOSE[@]}" up -d

CONTROL_CONTAINER="$(wait_for_service_container "${FSDS_PROJECT}" "fsds-control")"
BRIDGE_CONTAINER="$(wait_for_service_container "${FSDS_PROJECT}" "fsds-bridge")"

if ! TRACK_OUTPUT="$(load_random_e2e_track_with_retry "${CONTROL_CONTAINER}")"; then
  echo "Failed to load E2E random track:" >&2
  echo "${TRACK_OUTPUT}" >&2
  exit 1
fi

verify_starting_lap_precondition "${BRIDGE_CONTAINER}"

"${DV_COMPOSE[@]}" up -d

if [[ "${ROGUE_TALKER}" == "1" ]]; then
  ROGUE_CONTAINER="$(container_for_service "${DV_PROJECT}" "rogue-talker")"
  if [[ -z "${ROGUE_CONTAINER}" ]]; then
    echo "WARNING: rogue-talker container not found after up -d" >&2
  else
    echo "rogue-talker container running (${ROGUE_CONTAINER})"
  fi
fi

"${DV_COMPOSE[@]}" run --rm dv-e2e-test
DV_EXIT_CODE=$?

if [[ "${ROGUE_TALKER}" == "1" ]]; then
  if ! "${DV_COMPOSE[@]}" logs rogue-talker 2>/dev/null | grep -q "rogue_talker"; then
    echo "WARNING: rogue-talker produced no output (container may have crashed)" >&2
    "${DV_COMPOSE[@]}" logs rogue-talker 2>/dev/null || true
  elif ! "${DV_COMPOSE[@]}" logs rogue-talker 2>/dev/null | grep -q "entering publish loop"; then
    echo "WARNING: rogue-talker started but may not have entered the publish loop" >&2
    "${DV_COMPOSE[@]}" logs rogue-talker 2>/dev/null || true
  else
    echo "rogue-talker: publish loop confirmed active"
  fi
fi

exit "${DV_EXIT_CODE}"
