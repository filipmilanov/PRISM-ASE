#!/usr/bin/env bash
set -euo pipefail

OUTPUT_FILE="${DV_E2E_OUTPUT:-/tmp/e2e_diag.json}"
rm -f "${OUTPUT_FILE}"

echo "=== Starting full-lap E2E probe ===" >&2

# Run the probe node.  It writes JSON to OUTPUT_FILE on success and exits 0;
# on failure it prints the error to stdout and exits 1.
if ros2 run dv_e2e_test full_lap_probe; then
    echo "=== Probe completed successfully ===" >&2
else
    PROBE_RC=$?
    echo "=== Probe failed with exit code ${PROBE_RC} ===" >&2
    exit ${PROBE_RC}
fi

if [[ ! -f "${OUTPUT_FILE}" ]]; then
    echo "FAIL: diagnostic output file not found: ${OUTPUT_FILE}" >&2
    exit 1
fi

echo "=== Validating probe output ===" >&2
python3 -c "
import json, os, sys

with open('${OUTPUT_FILE}') as f:
    m = json.load(f)

errors = []
if m.get('doo_counter_max', -1) != 0:
    errors.append(f'cones hit: doo_counter_max={m[\"doo_counter_max\"]}')
expected_laps = int(os.environ.get('DV_E2E_EXPECTED_LAPS', '1'))
if m.get('extra_completed_laps', -1) < expected_laps:
    errors.append(f'laps not completed: extra_completed_laps={m.get(\"extra_completed_laps\")} (expected {expected_laps})')
if m.get('avg_steady_speed_mps', 0) < 2.5:
    errors.append(f'avg speed too low: {m.get(\"avg_steady_speed_mps\")}')
if not m.get('last_cmd_safe_stop', False):
    errors.append(f'last command not safe-stop: last_cmd={m.get(\"last_cmd\")}')

if errors:
    for e in errors:
        print(f'FAIL: {e}', file=sys.stderr)
    print(f'Diagnostics: {json.dumps(m)}', file=sys.stderr)
    sys.exit(1)

print(f'PASS: lap_completed={m[\"extra_completed_laps\"]}, doo=0, '
      f'avg_speed={m[\"avg_steady_speed_mps\"]:.2f}m/s, '
      f'safe_stop={m[\"last_cmd_safe_stop\"]}')
"
