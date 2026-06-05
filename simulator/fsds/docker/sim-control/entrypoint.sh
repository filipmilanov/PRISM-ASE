#!/usr/bin/env bash
set -euo pipefail

if [ "${ROS_SECURITY_ENABLE:-}" = "true" ]; then
  enclave_dir="${ROS_SECURITY_KEYSTORE}/enclaves/${ROS_SECURITY_ENCLAVE_OVERRIDE#/}"
  if [ ! -f "${enclave_dir}/key.pem" ]; then
    echo "ERROR: SROS2 keystore not found at ${enclave_dir}" >&2
    echo "Run: ./ros2-dv-stack/sros2/generate_keystore.sh" >&2
    exit 1
  fi
fi

export ROS_DISTRO="${ROS_DISTRO:-kilted}"
export RMW_IMPLEMENTATION="${RMW_IMPLEMENTATION:-rmw_zenoh_cpp}"
export ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}"
export ZENOH_SESSION_CONFIG_URI="${ZENOH_SESSION_CONFIG_URI:-/config/zenoh/session.host.json5}"
export VIRTUAL_ENV="/opt/fsds/venv"
export PATH="${VIRTUAL_ENV}/bin:${PATH}"
export PYTHONPATH="/opt/fsds/python:${PYTHONPATH:-}"

rpc_host="${FSDS_BRIDGE_RPC_HOST:-localhost}"
rpc_port="${FSDS_BRIDGE_RPC_PORT:-41451}"
startup_timeout="${FSDS_STARTUP_TIMEOUT_SEC:-120}"
rpc_timeout="${FSDS_RPC_TIMEOUT_SEC:-30}"
prism_namespace="${FSDS_PRISM_NAMESPACE:-fsds/prism}"
rpc_timeout_param="${rpc_timeout}"
if [[ "${rpc_timeout}" =~ ^[0-9]+$ ]]; then
  rpc_timeout_param="${rpc_timeout}.0"
fi

elapsed=0
while [[ "${elapsed}" -lt "${startup_timeout}" ]]; do
  if nc -z "${rpc_host}" "${rpc_port}" 2>/dev/null; then
    echo "RPC ready: ${rpc_host}:${rpc_port}"
    break
  fi
  sleep 1
  elapsed=$((elapsed + 1))
done
if [[ "${elapsed}" -ge "${startup_timeout}" ]]; then
  echo "RPC timeout after ${elapsed}s" >&2
  exit 1
fi

set +u
if [[ -f "/opt/ros/${ROS_DISTRO}/setup.bash" ]]; then
  source "/opt/ros/${ROS_DISTRO}/setup.bash"
fi
if [[ -f "/opt/fsds/ros_ws/install/setup.bash" ]]; then
  source "/opt/fsds/ros_ws/install/setup.bash"
fi
set -u

exec ros2 run sim_control fsds_control_node.py \
  --ros-args \
  -r "__ns:=/${prism_namespace#/}" \
  -p "rpc_host:=${rpc_host}" \
  -p "rpc_port:=${rpc_port}" \
  -p "rpc_timeout:=${rpc_timeout_param}" \
  -p "track_output_path:=${FSDS_TRACK_FILE:-/artifacts/tracks/current.json}" \
  -p "default_track_path:=${FSDS_DEFAULT_TRACK_FILE:-/opt/fsds/tracks/default_track.json}" \
  -p "auto_apply_on_reset:=${FSDS_AUTO_APPLY_ON_RESET:-true}"
