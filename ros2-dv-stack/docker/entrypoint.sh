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

DOMAIN_ID="${ROS_DOMAIN_ID:-42}"
CONTRACT="/opt/dv/contracts/protocol.json"

if [ -f "$CONTRACT" ]; then
  CONTRACT_DOMAIN=$(python3 -c "
import json, sys
with open('$CONTRACT') as f:
    data = json.load(f)
print(data.get('rosDomainId', ''))
" 2>/dev/null || echo "")
  if [ -n "$CONTRACT_DOMAIN" ] && [ "$CONTRACT_DOMAIN" != "$DOMAIN_ID" ]; then
    echo "ERROR: ROS_DOMAIN_ID ($DOMAIN_ID) does not match contract domain ID ($CONTRACT_DOMAIN)" >&2
    echo "Set ROS_DOMAIN_ID=$CONTRACT_DOMAIN or regenerate contracts/protocol.json" >&2
    exit 1
  fi
fi

exec "$@"
