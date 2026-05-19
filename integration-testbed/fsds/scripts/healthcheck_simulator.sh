#!/usr/bin/env bash
set -euo pipefail
test -f /var/run/fsds-simulator/ready
nc -z localhost 41451

