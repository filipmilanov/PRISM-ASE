#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEYSTORE_DIR="$ROOT_DIR/sros2/keystore"
POLICY_FILE="$ROOT_DIR/sros2/policies/prism_policy.xml"
IMAGE_NAME="integration-testbed-ros2-base"
CONTAINER_KEYSTORE_DIR="/workspace/sros2/keystore"
CONTAINER_POLICY_FILE="/workspace/sros2/policies/prism_policy.xml"

cd "$ROOT_DIR"

docker compose build ros2-base
rm -rf "$KEYSTORE_DIR"
mkdir -p "$ROOT_DIR/sros2"

docker run --rm \
  --user "$(id -u):$(id -g)" \
  -v "$ROOT_DIR:/workspace" \
  -w /workspace \
  "$IMAGE_NAME" \
  bash -lc "
    set -eo pipefail
    source /opt/ros/kilted/setup.bash
    ros2 security create_keystore '$CONTAINER_KEYSTORE_DIR'
    ros2 security create_enclave '$CONTAINER_KEYSTORE_DIR' /pure_pursuit_controller
    ros2 security create_enclave '$CONTAINER_KEYSTORE_DIR' /prism_adapter_node
    ros2 security create_permission '$CONTAINER_KEYSTORE_DIR' /pure_pursuit_controller '$CONTAINER_POLICY_FILE'
    ros2 security create_permission '$CONTAINER_KEYSTORE_DIR' /prism_adapter_node '$CONTAINER_POLICY_FILE'
  "
