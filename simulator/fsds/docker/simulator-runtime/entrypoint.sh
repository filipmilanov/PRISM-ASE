#!/usr/bin/env bash
set -euo pipefail

source /opt/fsds/scripts/lib/exit_codes.sh

settings_path="${FSDS_SETTINGS_PATH:-/config/fsds/settings.default.json}"
mode="${FSDS_MODE:-headless}"
simulator_root="${FSDS_SIMULATOR_ROOT:-/opt/fsds/bin}"
simulator_user="${FSDS_SIMULATOR_USER:-fsds}"
app="${FSDS_SIMULATOR_BIN:-}"
ready_dir="/var/run/fsds-simulator"
log_dir="/artifacts/logs/fsds-simulator"
home_dir="${log_dir}/home"
mkdir -p "${ready_dir}" "${log_dir}" "${home_dir}/.config" "${home_dir}/.cache"

if [[ ! -f "${settings_path}" ]]; then
  echo "FSDS_FAILED: reason=missing_settings path=${settings_path}" >&2
  exit "${EX_CONFIG}"
fi

if [[ "${mode}" != "headless" ]]; then
  if ! nvidia-smi >/dev/null 2>&1; then
    echo "FSDS_FAILED: reason=no_gpu" >&2
    exit "${EX_GPU}"
  fi
fi

if [[ "${mode}" == "x11" && -z "${DISPLAY:-}" ]]; then
  echo "FSDS_FAILED: reason=missing_display mode=x11" >&2
  exit "${EX_CONFIG}"
fi

if [[ -z "${app}" ]]; then
  while IFS= read -r candidate; do
    app="${candidate}"
    break
  done < <(find "${simulator_root}" -maxdepth 5 -type f -name '*-Linux-Shipping' -perm -111 | sort)
fi

if [[ -z "${app}" ]]; then
  while IFS= read -r candidate; do
    app="${candidate}"
    break
  done < <(find "${simulator_root}" -maxdepth 3 -type f -name '*.sh' -perm -111 | sort)
fi

if [[ -z "${app}" || ! -x "${app}" ]]; then
  echo "FSDS_FAILED: reason=missing_simulator_binary path=${app}" >&2
  exit "${EX_PROPRIETARY}"
fi

if ! id "${simulator_user}" >/dev/null 2>&1; then
  echo "FSDS_FAILED: reason=missing_runtime_user user=${simulator_user}" >&2
  exit "${EX_CONFIG}"
fi

chown -R "${simulator_user}:${simulator_user}" "${log_dir}" "${ready_dir}" || true

args=(
  "-unattended"
  "-nohmd"
  "-stdout"
  "-FullStdOutLogOutput"
  "-AllowStdOutLogVerbosity"
  "-abslog=${log_dir}/ue.log"
  "-ResX=${FSDS_RESOLUTION_X:-1280}"
  "-ResY=${FSDS_RESOLUTION_Y:-720}"
  "-ForceRes"
  "-settings"
  "${settings_path}"
)

if [[ "${mode}" != "x11" ]]; then
  args+=("-RenderOffscreen")
fi

if [[ "${mode}" == "headless" ]]; then
  args+=("-nullrhi")
elif [[ "${mode}" == "x11" ]]; then
  args+=("-windowed")
else
  echo "FSDS_FAILED: reason=invalid_mode mode=${mode}" >&2
  exit "${EX_USAGE}"
fi

term() {
  if [[ -n "${sim_pid:-}" ]]; then
    kill -INT "${sim_pid}" 2>/dev/null || true
    wait "${sim_pid}" 2>/dev/null || true
  fi
}
trap term TERM INT

command=(
  "env"
  "HOME=${home_dir}"
  "XDG_CONFIG_HOME=${home_dir}/.config"
  "XDG_CACHE_HOME=${home_dir}/.cache"
  "${app}"
)
if [[ "$(basename "${app}")" == *"-Linux-Shipping" ]]; then
  command+=("FSOnline")
fi
map="${FSDS_MAP:-/Game/TrainingMap}"
if [[ "${map}" != /* ]]; then
  map="/Game/${map}"
fi
command+=("${map}")
command+=("${args[@]}")

{
  echo "FSDS_MODE=${mode}"
  echo "FSDS_MAP=${map}"
  echo "FSDS_SETTINGS_PATH=${settings_path}"
  echo "FSDS_SIMULATOR_BIN=${app}"
  echo "FSDS_TRACK_GROUND_Z_CM=${FSDS_TRACK_GROUND_Z_CM:-0.0}"
} > "${log_dir}/launch.env"
printf '%q ' "${command[@]}" > "${log_dir}/launch.command"
printf '\n' >> "${log_dir}/launch.command"
echo "FSDS_LAUNCH: command=$(cat "${log_dir}/launch.command")"

runuser --user "${simulator_user}" -- "${command[@]}" > >(tee "${log_dir}/simulator.log") 2>&1 &
sim_pid="$!"

timeout="${FSDS_RPC_TIMEOUT_SEC:-120}"
for _ in $(seq 1 "${timeout}"); do
  if ! kill -0 "${sim_pid}" 2>/dev/null; then
    wait "${sim_pid}" 2>/dev/null || sim_exit="$?"
    echo "FSDS_FAILED: reason=simulator_exited exit_code=${sim_exit:-0}" >&2
    exit "${EX_SOFTWARE}"
  fi
rpc_port="${FSDS_BRIDGE_RPC_PORT:-41451}"
  if grep -Eq "FSDS_READY: rpc_port=${rpc_port}|Listening on port ${rpc_port}|ApiServer.*${rpc_port}" "${log_dir}/simulator.log" 2>/dev/null \
    || nc -z localhost "${rpc_port}" >/dev/null 2>&1; then
    date -Iseconds > "${ready_dir}/ready"
    echo "FSDS_READY: rpc_port=${rpc_port} at $(date -Iseconds)"
    if [[ "${mode}" == "x11" ]]; then
      echo "FSDS_READY: x11 display=${DISPLAY}"
    fi
    echo "FSDS_READY: map=${map} vehicle=FSCar settings=${settings_path}"
    wait "${sim_pid}"
    exit $?
  fi
  sleep 1
done

echo "FSDS_FAILED: reason=rpc_timeout timeout=${timeout}" >&2
kill "${sim_pid}" 2>/dev/null || true
exit "${EX_TIMEOUT}"
