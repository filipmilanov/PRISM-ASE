#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

failed=0
total=0

run_suite() {
    local name="$1"
    local dir="$2"
    local args="${3:-tests/ -v}"
    local runner="${4:-python3 -m pytest}"

    total=$((total + 1))
    echo "=== $name ==="
    if (cd "$SCRIPT_DIR/$dir" && $runner $args); then
        echo "  PASS  $name"
    else
        echo "  FAIL  $name"
        failed=$((failed + 1))
    fi
    echo
}

run_suite "fsds (unit)"             "fsds"                       "tests/unit/ -v"
run_suite "fsds-cli"                "fsds-cli"                   "tests/ -v"

echo "---"
echo "suites: $total  failed: $failed"
exit "$failed"
