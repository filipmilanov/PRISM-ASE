#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NETWORK_NAME="integration-testbed_prism_net"
LOOKAHEAD_VALUE="${LOOKAHEAD_VALUE:-1.8}"

contract_value() {
  local path="$1"
  python3 - "$ROOT_DIR/contracts/protocol.json" "$path" <<'PY'
import json
import sys

contract_path = sys.argv[1]
path = sys.argv[2].split(".")
with open(contract_path, "r", encoding="utf-8") as handle:
    value = json.load(handle)
for key in path:
    value = value[key]
print(value)
PY
}

cleanup() {
  cd "$ROOT_DIR"
  docker compose down -v >/dev/null 2>&1 || true
}

require_log() {
  local pattern="$1"
  local deadline=$((SECONDS + 30))
  while (( SECONDS < deadline )); do
    if docker compose logs --no-color adapter-node | grep -Fq "$pattern"; then
      return 0
    fi
    sleep 1
  done
  docker compose logs --no-color adapter-node >&2 || true
  echo "missing adapter-node log line: $pattern" >&2
  return 1
}

cd "$ROOT_DIR"
trap cleanup EXIT

TOPIC_CONES="$(contract_value topics.cones)"
TOPIC_CARSTATE="$(contract_value topics.carstate)"
TOPIC_GLOBAL_PATH="$(contract_value topics.global_path)"
SERVICE_SET_PARAMETERS="$(contract_value services.set_parameters)"

./sros2/generate_keystore.sh
docker compose build
docker compose up -d --wait

require_log "observed first sample on $TOPIC_CONES"
require_log "observed first sample on $TOPIC_CARSTATE"
require_log "observed first sample on $TOPIC_GLOBAL_PATH"

service_output="$(
  docker compose exec -T adapter-node \
    ros2 service call "$SERVICE_SET_PARAMETERS" prism_msgs/srv/SetParameters \
    "{auth_token: '', parameters: [{name: 'lookahead', value: {type: 3, double_value: $LOOKAHEAD_VALUE}}]}"
)"
printf '%s\n' "$service_output"
grep -Fq "successful=True" <<<"$service_output"

backend_output="$(
  docker compose exec -T adapter-node \
    bash -lc "source /opt/prism/ros2_ws/install/setup.bash && python3 - <<'PY'
import json

import rclpy
from rcl_interfaces.srv import GetParameters
from rclpy.node import Node

rclpy.init(args=['--ros-args', '--enclave', '/prism_adapter_node'])
node = Node('sros2_backend_probe')
client = node.create_client(GetParameters, '/pure_pursuit_controller/get_parameters')
if not client.wait_for_service(timeout_sec=5.0):
    raise RuntimeError('backend get_parameters service unavailable')
request = GetParameters.Request()
request.names = ['lookahead']
future = client.call_async(request)
rclpy.spin_until_future_complete(node, future, timeout_sec=5.0)
response = future.result()
if response is None:
    raise RuntimeError('backend get_parameters call returned no response')
print(json.dumps({
    'name': response.values[0].type if response.values else None,
    'double_value': response.values[0].double_value if response.values else None,
}))
node.destroy_node()
rclpy.shutdown()
PY"
)"
printf '%s\n' "$backend_output"
grep -Fq "\"double_value\": $LOOKAHEAD_VALUE" <<<"$backend_output"

if docker run --rm \
  --network "$NETWORK_NAME" \
  -e ROS_DOMAIN_ID="${ROS_DOMAIN_ID:-42}" \
  -e RMW_IMPLEMENTATION=rmw_zenoh_cpp \
  -e ROS_SECURITY_ENABLE=true \
  -e ROS_SECURITY_STRATEGY=Enforce \
  -e ROS_SECURITY_KEYSTORE=/sros2/keystore \
  -v "$ROOT_DIR/sros2/keystore:/sros2/keystore:ro" \
  integration-testbed-mock-stack \
  bash -lc "source /opt/prism/ros2_ws/install/setup.bash && python3 - <<'PY'
import time

import rclpy
from prism_msgs.msg import ConeArray
from rclpy.node import Node

rclpy.init(args=['--ros-args', '--enclave', '/rogue_talker'])
node = Node('rogue_talker')
publisher = node.create_publisher(ConeArray, '${TOPIC_CONES}', 10)
publisher.publish(ConeArray())
for _ in range(5):
    rclpy.spin_once(node, timeout_sec=0.1)
    time.sleep(0.1)
node.destroy_node()
rclpy.shutdown()
PY"
then
  echo "rogue publisher unexpectedly succeeded" >&2
  exit 1
fi

echo "sros2 compatibility gate passed"
