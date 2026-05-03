#!/usr/bin/env bash
set -euo pipefail

source /opt/fsds/scripts/lib/exit_codes.sh

settings_path="${FSDS_SETTINGS_PATH:-/config/fsds/settings.default.json}"
mode="${FSDS_MODE:-pixelstreaming}"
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

if ! command -v nvidia-smi >/dev/null 2>&1 || ! nvidia-smi >/dev/null 2>&1; then
  echo "FSDS_FAILED: reason=no_gpu" >&2
  exit "${EX_GPU}"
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

Xvfb :99 -screen 0 "${FSDS_RESOLUTION_X:-1280}x${FSDS_RESOLUTION_Y:-720}x24" &
xvfb_pid="$!"
export DISPLAY=:99

args=(
  "-unattended"
  "-RenderOffscreen"
  "-nohmd"
  "-stdout"
  "-FullStdOutLogOutput"
  "-AllowStdOutLogVerbosity"
  "-ResX=${FSDS_RESOLUTION_X:-1280}"
  "-ResY=${FSDS_RESOLUTION_Y:-720}"
  "-ForceRes"
  "-settings"
  "${settings_path}"
)

if [[ "${mode}" == "pixelstreaming" ]]; then
  args+=("-PixelStreamingIP=${PS_IP:-127.0.0.1}" "-PixelStreamingPort=${PS_PORT:-8888}")
elif [[ "${mode}" != "headless" ]]; then
  echo "FSDS_FAILED: reason=invalid_mode mode=${mode}" >&2
  kill "${xvfb_pid}" || true
  exit "${EX_USAGE}"
fi

term() {
  if [[ -n "${sim_pid:-}" ]]; then
    kill -INT "${sim_pid}" 2>/dev/null || true
    wait "${sim_pid}" 2>/dev/null || true
  fi
  kill "${xvfb_pid}" 2>/dev/null || true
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

runuser --user "${simulator_user}" -- "${command[@]}" > >(tee "${log_dir}/simulator.log") 2>&1 &
sim_pid="$!"

timeout="${FSDS_RPC_TIMEOUT_SEC:-120}"
for _ in $(seq 1 "${timeout}"); do
  if ! kill -0 "${sim_pid}" 2>/dev/null; then
    wait "${sim_pid}" 2>/dev/null || sim_exit="$?"
    echo "FSDS_FAILED: reason=simulator_exited exit_code=${sim_exit:-0}" >&2
    kill "${xvfb_pid}" 2>/dev/null || true
    exit "${EX_SOFTWARE}"
  fi
  if grep -Eq "FSDS_READY: rpc_port=41451|Listening on port 41451|ApiServer.*41451" "${log_dir}/simulator.log" 2>/dev/null \
    || nc -z localhost 41451 >/dev/null 2>&1; then
    date -Iseconds > "${ready_dir}/ready"
    echo "FSDS_READY: rpc_port=41451 at $(date -Iseconds)"
    if [[ "${mode}" == "pixelstreaming" ]]; then
      echo "FSDS_READY: pixel_streaming signalling=${PS_IP:-127.0.0.1}:${PS_PORT:-8888}"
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
