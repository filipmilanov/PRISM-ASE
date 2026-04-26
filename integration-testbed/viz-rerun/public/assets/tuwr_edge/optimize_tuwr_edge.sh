#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

exec npx --yes @gltf-transform/cli optimize \
  "$script_dir/tuwr_edge.glb" \
  "$script_dir/tuwr_edge.min.glb"
