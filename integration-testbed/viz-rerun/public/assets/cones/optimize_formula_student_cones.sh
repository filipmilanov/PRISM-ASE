#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

for glb in "$script_dir"/traffic-cone-*.glb; do
  [ -e "$glb" ] || continue
  case "$glb" in
    *.min.glb)
      continue
      ;;
  esac
  out="${glb%.glb}.min.glb"
  npx --yes @gltf-transform/cli optimize "$glb" "$out"
done
