#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'EOF'
Usage: ./run-fsds.sh [--profile NAME[,NAME...]] COMMAND [OPTIONS]

FSDS simulator stack manager and simulation control CLI.

Profiles (comma-separated, e.g. --profile x11,gamepad):
  default     Headless operation. No display required, uses -nullrhi.
              RPC accessible on port 41451. [default]
  headless    Same as default but uses headless settings (ViewMode: NoDisplay).
              Add --no-gpu for CPU-only operation.
  x11         GPU rendering on the host X11/XWayland display.
              Requires DISPLAY, /tmp/.X11-unix, and Xauthority access.
  bridge      Bridge networking with published ports.
              Cannot be combined with other profiles.
  gamepad     Gamepad control overlay for hand-driving.
  monitor     Web monitor overlay at http://localhost:8088.

Commands:
  --help          Show this help and exit.
  <no command>    Same as: up, using any top-level --profile value.
  up              Start the FSDS stack; use --build to force image rebuilds.
  down            Stop and remove the FSDS stack.
  build-simulator Build the packaged Unreal/FSDS simulator artifact.
  build-images    Build FSDS Docker images from current artifacts/source.
  rebuild-all     Build simulator artifact, then Docker images.
  pause           Pause the running simulation.
  resume          Resume the paused simulation.
  restart         Reset the simulation (vehicle returns to start).
  load-track      Load a track JSON file into the simulation.
  load-random-track Generate and load a random track.
  status          Show simulation connection and pause state.
  ps              Show running FSDS containers.

For detailed help on a sub-command:
  ./run-fsds.sh up --help
  ./run-fsds.sh load-track --help
  ./run-fsds.sh load-random-track --help

If the Python CLI is installed, commands delegate to fsds-cli.
Otherwise, Docker Compose commands fall back to docker compose directly.
EOF
}

if [[ $# -gt 0 && "$1" =~ ^(--help|-h)$ ]]; then
  usage
  exit 0
fi

CLI_DIR="${ROOT_DIR}/fsds-cli"
COMPOSE_DIR="${ROOT_DIR}/fsds/compose"
export FSDS_COMPOSE_DIR="${COMPOSE_DIR}"

require_fsds_cli_click() {
  if ! python3 -c "import click" >/dev/null 2>&1; then
    echo "ERROR: missing Python dependency 'click' required by fsds-cli." >&2
    echo "Install it from the FSDS CLI directory with:" >&2
    echo "  cd ${ROOT_DIR}/fsds-cli && pip install -e ." >&2
    return 1
  fi
}

# Try Python CLI first; fall back to docker compose for lifecycle commands.
delegate_to_python_cli() {
  if [[ -f "${CLI_DIR}/fsds_cli/cli.py" ]]; then
    require_fsds_cli_click || return 1
    PYTHONPATH="${CLI_DIR}:${PYTHONPATH:-}" exec python3 -m fsds_cli.cli "$@"
  elif python3 -c "import fsds_cli" 2>/dev/null; then
    require_fsds_cli_click || return 1
    exec python3 -m fsds_cli.cli "$@"
  elif pip3 show fsds-cli >/dev/null 2>&1; then
    require_fsds_cli_click || return 1
    exec fsds-cli "$@"
  else
    echo "Warning: fsds-cli not installed. Falling back to docker compose." >&2
    return 1
  fi
}

# Build the compose file list for the given profiles.
# Writes one -f <path> pair per line on stdout.
compose_files() {
  printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.yml"
  if [[ -f "${COMPOSE_DIR}/docker-compose.override.yml" ]]; then
    printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.override.yml"
  fi
  local p
  for p in "$@"; do
    case "${p}" in
      headless)
        if [[ -f "${COMPOSE_DIR}/docker-compose.headless.yml" ]]; then
          printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.headless.yml"
        fi
        if ! nvidia-smi >/dev/null 2>&1; then
          if [[ -f "${COMPOSE_DIR}/docker-compose.headless-nogpu.yml" ]]; then
            printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.headless-nogpu.yml"
          fi
        fi
        ;;
      x11)
        if [[ -f "${COMPOSE_DIR}/docker-compose.x11.yml" ]]; then
          printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.x11.yml"
        fi
        ;;
      bridge)
        if [[ -f "${COMPOSE_DIR}/docker-compose.bridge.yml" ]]; then
          printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.bridge.yml"
        fi
        ;;
      gamepad)
        if [[ -f "${COMPOSE_DIR}/docker-compose.gamepad.yml" ]]; then
          printf '%s\n' "-f" "${COMPOSE_DIR}/docker-compose.gamepad.yml"
        fi
        ;;
    esac
  done
}

# Comma-join profiles for the Python CLI (which expects --profile x11,gamepad).
_profile_arg() {
  local IFS=','
  printf '%s' "$*"
}

# Expand profiles array into repeated --profile flags (for docker compose fallback).
profile_flags() {
  local p
  for p in "$@"; do
    printf '%s\n' "--profile" "${p}"
  done
}

discover_fsds_projects() {
  docker ps -a \
    --filter "label=com.docker.compose.project.working_dir=${COMPOSE_DIR}" \
    --format '{{.Label "com.docker.compose.project"}}' \
    | sort -u
}

fallback_ps_discovered() {
  if ! docker ps \
    --filter "label=com.docker.compose.project.working_dir=${COMPOSE_DIR}" \
    --format 'table {{.Label "com.docker.compose.project"}}\t{{.Label "com.docker.compose.service"}}\t{{.Names}}\t{{.Status}}\t{{.Image}}'; then
    return 1
  fi
}

fallback_down_discovered() {
  local project container config_files env_file working_dir file
  mapfile -t projects < <(discover_fsds_projects)
  if [[ "${#projects[@]}" -eq 0 ]]; then
    echo "No running FSDS stacks found."
    return 0
  fi
  for project in "${projects[@]}"; do
    [[ -n "${project}" ]] || continue
    container="$(docker ps -a -q \
      --filter "label=com.docker.compose.project.working_dir=${COMPOSE_DIR}" \
      --filter "label=com.docker.compose.project=${project}" \
      | head -1)"
    [[ -n "${container}" ]] || continue
    config_files="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "${container}")"
    env_file="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.environment_file" }}' "${container}" 2>/dev/null || true)"
    working_dir="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "${container}")"
    compose_args=()
    if [[ -n "${env_file}" && "${env_file}" != "<no value>" ]]; then
      compose_args+=("--env-file=${env_file}")
    fi
    IFS=',' read -r -a files <<<"${config_files}"
    for file in "${files[@]}"; do
      [[ -n "${file}" ]] && compose_args+=("-f" "${file}")
    done
    for profile in default headless x11 bridge gamepad monitor; do
      compose_args+=("--profile" "${profile}")
    done
    (cd "${working_dir}" && docker compose "${compose_args[@]}" -p "${project}" down -v)
  done
}

prepare_x11_env() {
  local found=0
  local p
  for p in "$@"; do
    [[ "${p}" == "x11" ]] && found=1 && break
  done
  if [[ "${found}" -eq 0 ]]; then
    return
  fi
  if [[ -z "${DISPLAY:-}" ]]; then
    echo "Error: --profile x11 requires DISPLAY to be set." >&2
    exit 2
  fi
  if [[ -z "${FSDS_XAUTHORITY:-}" ]]; then
    if [[ -n "${XAUTHORITY:-}" ]]; then
      export FSDS_XAUTHORITY="${XAUTHORITY}"
    else
      export FSDS_XAUTHORITY="${HOME}/.Xauthority"
    fi
  fi
  if [[ ! -f "${FSDS_XAUTHORITY}" ]]; then
    echo "Error: --profile x11 requires an Xauthority file at FSDS_XAUTHORITY=${FSDS_XAUTHORITY}." >&2
    echo "Set FSDS_XAUTHORITY or XAUTHORITY to a readable Xauthority file." >&2
    exit 2
  fi
}

# Split comma-separated profile string, append to named array.
_split_profiles() {
  local -n _out=$1
  local value="$2"
  local IFS=','
  local part
  for part in ${value}; do
    part="${part#"${part%%[![:space:]]*}"}"
    part="${part%"${part##*[![:space:]]}"}"
    if [[ -n "${part}" ]]; then
      _out+=("${part}")
    fi
  done
}

parse_lifecycle_args() {
  PARSED_PROFILE=()
  PARSED_ARGS=()
  local -n rest_ref=$1
  local i=0
  while [[ "${i}" -lt "${#rest_ref[@]}" ]]; do
    case "${rest_ref[$i]}" in
      --profile)
        if [[ "$((i + 1))" -ge "${#rest_ref[@]}" ]]; then
          echo "Error: --profile requires a value" >&2
          exit 2
        fi
        _split_profiles PARSED_PROFILE "${rest_ref[$((i + 1))]}"
        i=$((i + 2))
        ;;
      --profile=*)
        _split_profiles PARSED_PROFILE "${rest_ref[$i]#--profile=}"
        i=$((i + 1))
        ;;
      *)
        PARSED_ARGS+=("${rest_ref[$i]}")
        i=$((i + 1))
        ;;
    esac
  done
  if [[ "${#PARSED_PROFILE[@]}" -eq 0 ]]; then
    PARSED_PROFILE=("${DEFAULT_PROFILE[@]:-default}")
  fi
}

extract_invocation() {
  DEFAULT_PROFILE=()
  DEFAULT_PROFILE_EXPLICIT=0
  INVOCATION_ARGS=("$@")
  while [[ "${#INVOCATION_ARGS[@]}" -gt 0 ]]; do
    case "${INVOCATION_ARGS[0]}" in
      --profile)
        if [[ "${#INVOCATION_ARGS[@]}" -lt 2 ]]; then
          echo "Error: --profile requires a value" >&2
          exit 2
        fi
        DEFAULT_PROFILE_EXPLICIT=1
        _split_profiles DEFAULT_PROFILE "${INVOCATION_ARGS[1]}"
        INVOCATION_ARGS=("${INVOCATION_ARGS[@]:2}")
        ;;
      --profile=*)
        DEFAULT_PROFILE_EXPLICIT=1
        _split_profiles DEFAULT_PROFILE "${INVOCATION_ARGS[0]#--profile=}"
        INVOCATION_ARGS=("${INVOCATION_ARGS[@]:1}")
        ;;
      *)
        break
        ;;
    esac
  done
  if [[ "${#DEFAULT_PROFILE[@]}" -eq 0 ]]; then
    DEFAULT_PROFILE=(default)
  fi
}

# Validate: bridge cannot be combined with other profiles.
_validate_profiles() {
  local has_bridge=0
  local count=$#
  local p
  for p in "$@"; do
    [[ "${p}" == "bridge" ]] && has_bridge=1 && break
  done
  if [[ "${has_bridge}" -eq 1 && "${count}" -gt 1 ]]; then
    echo "Error: --profile bridge cannot be combined with other profiles." >&2
    exit 2
  fi
}

has_profile() {
  local needle="$1"
  shift
  local p
  for p in "$@"; do
    [[ "${p}" == "${needle}" ]] && return 0
  done
  return 1
}

print_monitor_url() {
  local host="${FSDS_MONITOR_HOST:-localhost}"
  local port="${FSDS_MONITOR_PORT:-8088}"
  echo "FSDS monitor available at http://${host}:${port}"
}

build_simulator_artifact() {
  local script="${ROOT_DIR}/fsds/scripts/build_simulator.sh"
  if [[ ! -f "${script}" ]]; then
    echo "Error: build-simulator requires an FSDS source checkout with ${script}." >&2
    exit 1
  fi
  "${script}"
}

build_images() {
  local -n _profiles=$1
  shift
  delegate_to_python_cli --profile "$(_profile_arg "${_profiles[@]}")" build-images "$@" || {
    echo "Error: docker compose cannot build images in this configuration." >&2
    echo "The FSDS source tree is assembled at build time from the base archive" >&2
    echo "and patch overlay. Use the Python CLI (fsds-cli) or build_images.sh directly." >&2
    exit 1
  }
}

# Lifecycle commands
extract_invocation "$@"

if [[ "${#INVOCATION_ARGS[@]}" -gt 0 ]]; then
  case "${INVOCATION_ARGS[0]}" in
    build-images|build-simulator|rebuild-all)
      require_fsds_cli_click
      ;;
  esac
fi

if [[ "${#INVOCATION_ARGS[@]}" -eq 0 ]]; then
  _validate_profiles "${DEFAULT_PROFILE[@]}"
  prepare_x11_env "${DEFAULT_PROFILE[@]}"
  if has_profile monitor "${DEFAULT_PROFILE[@]}"; then
    print_monitor_url
  fi
  delegate_to_python_cli --profile "$(_profile_arg "${DEFAULT_PROFILE[@]}")" up || {
    profiles=("${DEFAULT_PROFILE[@]}")
    mapfile -t compose_args < <(compose_files "${profiles[@]}")
    mapfile -t profile_args < <(profile_flags "${profiles[@]}")
    docker compose "${compose_args[@]}" "${profile_args[@]}" up -d
  }
elif [[ "${INVOCATION_ARGS[0]}" == "up" ]]; then
  remaining=("${INVOCATION_ARGS[@]:1}")
  parse_lifecycle_args remaining
  _validate_profiles "${PARSED_PROFILE[@]}"
  prepare_x11_env "${PARSED_PROFILE[@]}"
  if has_profile monitor "${PARSED_PROFILE[@]}"; then
    print_monitor_url
  fi
  delegate_to_python_cli --profile "$(_profile_arg "${PARSED_PROFILE[@]}")" up "${PARSED_ARGS[@]}" || {
    mapfile -t compose_args < <(compose_files "${PARSED_PROFILE[@]}")
    mapfile -t profile_args < <(profile_flags "${PARSED_PROFILE[@]}")
    docker compose "${compose_args[@]}" "${profile_args[@]}" up -d
  }
elif [[ "${INVOCATION_ARGS[0]}" == "down" ]]; then
  remaining=("${INVOCATION_ARGS[@]:1}")
  parse_lifecycle_args remaining
  if [[ "${DEFAULT_PROFILE_EXPLICIT}" -eq 0 && "${#remaining[@]}" -eq 0 ]]; then
    delegate_to_python_cli down || fallback_down_discovered
  else
    delegate_to_python_cli --profile "$(_profile_arg "${PARSED_PROFILE[@]}")" down "${PARSED_ARGS[@]}" || {
      mapfile -t compose_args < <(compose_files "${PARSED_PROFILE[@]}")
      mapfile -t profile_args < <(profile_flags "${PARSED_PROFILE[@]}")
      docker compose "${compose_args[@]}" "${profile_args[@]}" down -v
    }
  fi
elif [[ "${INVOCATION_ARGS[0]}" == "build" ]]; then
  echo "Error: ambiguous command 'build'. Use build-simulator, build-images, or rebuild-all." >&2
  exit 2
elif [[ "${INVOCATION_ARGS[0]}" == "build-images" ]]; then
  remaining=("${INVOCATION_ARGS[@]:1}")
  parse_lifecycle_args remaining
  build_images PARSED_PROFILE "${PARSED_ARGS[@]}"
elif [[ "${INVOCATION_ARGS[0]}" == "build-simulator" ]]; then
  delegate_to_python_cli --profile "${DEFAULT_PROFILE[0]:-default}" build-simulator || build_simulator_artifact
elif [[ "${INVOCATION_ARGS[0]}" == "rebuild-all" ]]; then
  remaining=("${INVOCATION_ARGS[@]:1}")
  parse_lifecycle_args remaining
  delegate_to_python_cli --profile "$(_profile_arg "${PARSED_PROFILE[@]}")" rebuild-all "${PARSED_ARGS[@]}" || {
    build_simulator_artifact
    build_images PARSED_PROFILE "${PARSED_ARGS[@]}"
  }
else
  # Control commands - require the Python CLI
  if [[ "${INVOCATION_ARGS[0]}" == "ps" && "${DEFAULT_PROFILE_EXPLICIT}" -eq 0 ]]; then
    delegate_to_python_cli ps || fallback_ps_discovered
  else
    delegate_to_python_cli "${INVOCATION_ARGS[@]}"
  fi
fi
