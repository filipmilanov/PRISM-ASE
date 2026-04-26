#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

exec blender --background --python "$script_dir/build_tuwr_edge.py" -- \
  "$script_dir/mftc3.fbx" \
  "$script_dir" \
  tuwr_edge \
  detailed
