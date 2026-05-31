#!/usr/bin/env bash
set -euo pipefail

# Guardrail: verify that only the whitelisted simulator files have been modified
# relative to origin/master.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

cd "$REPO_ROOT"

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

BASE_REF="${DV_GUARDRAIL_BASE:-HEAD}"

echo "=== DV Stack Guardrail ==="
echo "Checking simulator/ and frontend/ against ${BASE_REF}..."

# Whitelist of allowed changes
ALLOWED_FILES=(
  "simulator/fsds/third_party/fsds/AirSim/AirLib/include/vehicles/car/api/CarApiBase.hpp"
  "simulator/fsds/third_party/fsds/ros2/src/fs_msgs/msg/Cone.msg"
  "simulator/fsds/third_party/fsds/ros2/src/fs_msgs/msg/Track.msg"
  "simulator/fsds/third_party/fsds/ros2/src/fsds_ros2_bridge/src/airsim_ros_wrapper.cpp"
  "simulator/fsds/third_party/fsds/ros2/src/fsds_ros2_bridge/include/airsim_ros_wrapper.h"
)

FAILED=0

# Get list of changed files in simulator/ and frontend/
CHANGED=$(git diff --name-only "${BASE_REF}" -- simulator/ frontend/ 2>/dev/null || true)
if [ -z "$CHANGED" ]; then
  echo -e "${GREEN}PASS: No files changed in simulator/ or frontend/ relative to ${BASE_REF}${NC}"
else
  while IFS= read -r file; do
    [ -z "$file" ] && continue
    ALLOWED=0
    for a in "${ALLOWED_FILES[@]}"; do
      if [ "$file" = "$a" ]; then
        ALLOWED=1
        break
      fi
    done
    if [ "$ALLOWED" -eq 1 ]; then
      echo -e "  ${GREEN}ALLOWED${NC}: $file"
    else
      echo -e "  ${RED}UNEXPECTED DIFF${NC}: $file"
      FAILED=1
    fi
  done <<< "$CHANGED"
fi

# Check fs_msgs synchronization
echo ""
echo "=== fs_msgs Synchronization Check ==="

FSDS_MSGS="simulator/fsds/third_party/fsds/ros2/src/fs_msgs"
DV_MSGS="ros2-dv-stack/ros2_ws/src/fs_msgs"

for subdir in msg srv; do
  if ! diff -rq "$FSDS_MSGS/$subdir" "$DV_MSGS/$subdir" 2>/dev/null; then
    echo -e "  ${RED}MISMATCH${NC}: $subdir/ differs between $FSDS_MSGS and $DV_MSGS"
    diff -r "$FSDS_MSGS/$subdir" "$DV_MSGS/$subdir" 2>/dev/null || true
    FAILED=1
  else
    echo -e "  ${GREEN}OK${NC}: $subdir/ byte-identical"
  fi
done

if [ "$FAILED" -eq 1 ]; then
  echo -e "\n${RED}GUARDRAIL FAILED${NC}"
  exit 1
else
  echo -e "\n${GREEN}GUARDRAIL PASSED${NC}"
  exit 0
fi
