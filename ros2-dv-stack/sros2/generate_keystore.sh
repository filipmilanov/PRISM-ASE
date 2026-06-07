#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
KEYSTORE_DIR="$SCRIPT_DIR/keystore"
POLICY_DIR="$SCRIPT_DIR/policies"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

DOCKER_IMAGE="dv-stack/dv-path-follower:local"

run_native() {
  echo "=== Generating SROS2 keystore (native) ==="

  rm -rf "$KEYSTORE_DIR"

  ros2 security create_keystore "$KEYSTORE_DIR"

  for enclave in /dv_path_follower /dv_e2e_probe /dv_raceline_optimizer /fsds_ros2_bridge /fsds_control_node; do
    echo "  Creating enclave: ${enclave}"
    ros2 security create_enclave "$KEYSTORE_DIR" "${enclave}"
  done

  ros2 security create_permission "$KEYSTORE_DIR" /dv_path_follower "$POLICY_DIR/dv_policy.xml"
  ros2 security create_permission "$KEYSTORE_DIR" /dv_e2e_probe "$POLICY_DIR/dv_policy.xml"
  ros2 security create_permission "$KEYSTORE_DIR" /dv_raceline_optimizer "$POLICY_DIR/dv_policy.xml"
  ros2 security create_permission "$KEYSTORE_DIR" /fsds_ros2_bridge "$POLICY_DIR/dv_policy.xml"
  ros2 security create_permission "$KEYSTORE_DIR" /fsds_control_node "$POLICY_DIR/dv_policy.xml"

  print_summary
}

run_docker() {
  echo "=== Generating SROS2 keystore (via ${DOCKER_IMAGE}) ==="

  docker run --rm \
    -v "${REPO_ROOT}:/workspace" \
    -w /workspace \
    --entrypoint bash \
    "${DOCKER_IMAGE}" \
    -lc "source /opt/ros/\${ROS_DISTRO}/setup.bash && ./ros2-dv-stack/sros2/generate_keystore.sh --docker"

  print_summary
}

print_summary() {
  echo "=== Keystore generated at $KEYSTORE_DIR ==="
  ls -la "$KEYSTORE_DIR"
  echo ""
  echo "Enclaves:"
  find "$KEYSTORE_DIR/enclaves" -maxdepth 1 -mindepth 1 -type d | sort | while read -r d; do
    echo "  $(basename "$d")"
  done
}

# Main: -native flag is used internally when the Docker container calls this script
if [ "${1:-}" = "--docker" ]; then
  run_native
elif command -v ros2 >/dev/null 2>&1; then
  run_native
elif docker image inspect "${DOCKER_IMAGE}" >/dev/null 2>&1; then
  run_docker
else
  echo "ERROR: ros2 CLI not found and Docker image ${DOCKER_IMAGE} not available." >&2
  echo "" >&2
  echo "Options:" >&2
  echo "  1. Install ROS 2 and ros-kilted-sros2 on this host, or" >&2
  echo "  2. Build the Docker image: docker compose -f ros2-dv-stack/docker-compose.yml build dv-path-follower" >&2
  exit 1
fi
