#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

require_cmd docker

if (( "$#" == 0 )); then
  die "${EX_USAGE}" "usage: $0 <image> [<image>...]"
fi

for image in "$@"; do
  label="$(docker image inspect "${image}" --format '{{ index .Config.Labels "com.fsds.distributable" }}' 2>/dev/null || true)"
  if [[ "${label}" != "true" ]]; then
    die "${EX_SECURITY}" "refusing to publish non-distributable image: ${image} label=${label:-missing}"
  fi
  log "PUBLISHABLE_OK: ${image}"
done

