#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

export RMW_IMPLEMENTATION=rmw_zenoh_cpp
"${REPO_ROOT}/scripts/verify_rmw.sh"
require_cmd docker

docker build -f "${REPO_ROOT}/docker/zenoh-router/Dockerfile" -t fsds/zenoh-router:local "${REPO_ROOT}"

container_name="fsds-zenoh-local-test"
docker rm -f "${container_name}" >/dev/null 2>&1 || true
docker run -d --rm --name "${container_name}" --network host fsds/zenoh-router:local >/dev/null
cleanup() {
  docker rm -f "${container_name}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

for _ in $(seq 1 10); do
  if nc -z localhost 7447 >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
nc -z localhost 7447 >/dev/null 2>&1 || die "${EX_TIMEOUT}" "Zenoh router did not open 7447"

listener_log="$(mktemp)"
docker run -d --rm --network host \
  --name fsds-zenoh-listener-test \
  --entrypoint bash \
  -e RMW_IMPLEMENTATION=rmw_zenoh_cpp \
  -e ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}" \
  fsds/ros-bridge:local \
  -lc "source /opt/ros/${ROS_DISTRO:-kilted}/setup.bash && source /opt/fsds/ros_ws/install/setup.bash && timeout 20 ros2 run demo_nodes_cpp listener" >/tmp/fsds-zenoh-listener.cid

listener_id="$(cat /tmp/fsds-zenoh-listener.cid)"
sleep 2
docker run --rm --network host \
  --entrypoint bash \
  -e RMW_IMPLEMENTATION=rmw_zenoh_cpp \
  -e ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}" \
  fsds/ros-bridge:local \
  -lc "source /opt/ros/${ROS_DISTRO:-kilted}/setup.bash && source /opt/fsds/ros_ws/install/setup.bash && timeout 8 ros2 run demo_nodes_cpp talker" >/tmp/fsds-zenoh-talker.log 2>&1 || true

docker logs "${listener_id}" > "${listener_log}" 2>&1 || true
docker rm -f "${listener_id}" >/dev/null 2>&1 || true

if ! grep -q "I heard" "${listener_log}"; then
  printf '%s\n' "Listener log:" >&2
  cat "${listener_log}" >&2
  printf '%s\n' "Talker log:" >&2
  cat /tmp/fsds-zenoh-talker.log >&2
  die "${EX_TIMEOUT}" "Zenoh talker/listener did not exchange a message"
fi

log "ZENOH_LOCAL_READY: talker_listener=pass router=localhost:7447"
