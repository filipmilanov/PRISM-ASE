#!/usr/bin/env bash
set -euo pipefail
nc -z "${ZENOH_ROUTER_HOST:-localhost}" 7447

