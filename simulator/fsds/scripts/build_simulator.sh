#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/prepare_fsds_patch.sh"
load_pins

require_cmd docker
assets_dir="${REPO_ROOT}/third_party/fsds-lfs-assets"
patch_file="${REPO_ROOT}/third_party/fsds-lfs-assets.patch"
fsds_root="${REPO_ROOT}/third_party/fsds"
build_date="${FSDS_BUILD_DATE:-local}"

if [[ ! -d "${assets_dir}" ]]; then
  if [[ "${FSDS_FETCH_ASSETS:-1}" == "1" ]]; then
    log "FSDS_ASSETS_MISSING: running scripts/fetch_fsds_assets.sh"
    "${SCRIPT_DIR}/fetch_fsds_assets.sh"
  else
    die "${EX_PROPRIETARY}" "FSDS base assets are missing; run ./scripts/fetch_fsds_assets.sh or set FSDS_FETCH_ASSETS=1"
  fi
fi

prepare_fsds_patch "${fsds_root}" "${assets_dir}" "${patch_file}"

mkdir -p "${REPO_ROOT}/artifacts/simulator"
docker build \
  --build-arg "UE_427_BUILDER_IMAGE=${UE_427_BUILDER_IMAGE}" \
  --build-arg "VCS_REF=local" \
  --build-arg "BUILD_DATE=${build_date}" \
  -f "${REPO_ROOT}/docker/simulator-builder/Dockerfile" \
  -t fsds/simulator-builder:local \
  "${REPO_ROOT}"

uproject="$(find "${assets_dir}" -maxdepth 4 -name '*.uproject' -print -quit)"
if [[ -z "${uproject}" ]]; then
  die "${EX_PROPRIETARY}" "missing FSDS .uproject under ${assets_dir}"
fi

builder_command="$(cat <<'BUILDER_COMMAND'
set -euo pipefail

# Merge: copy read-only base, then apply patch
cp -a /workspace/fsds-base/. /workspace/fsds/
cd /workspace/fsds && patch -p1 -s < /workspace/fsds-lfs-assets.patch

chown -R ue4:ue4 /workspace/.ccache /workspace/.unreal-ddc /workspace/fsds
chmod -R u+w /workspace/fsds

rm -rf /workspace/fsds/UE4Project/Plugins/AirSim/Source/AirLib

# clean.sh inside build.sh does `rm -rf Saved`, but Saved/ is a Docker
# volume mount point so rmdir fails with EBUSY. Patch it to delete contents.
sed -i '/rm -rf Saved/d' /workspace/fsds/UE4Project/clean.sh

runuser -u ue4 -- bash -lc '
set -euo pipefail
export UE_SharedDataCachePath=/workspace/.unreal-ddc

disable_engine_vr_plugins() {
  for plugin in \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/OpenXR/OpenXR.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/OpenXREyeTracker/OpenXREyeTracker.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/OpenXRHandTracking/OpenXRHandTracking.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/OpenXRMsftHandInteraction/OpenXRMsftHandInteraction.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/Oculus/OculusOpenXR/OculusOpenXR.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/Oculus/OculusVR/OculusVR.uplugin \
    /home/ue4/UnrealEngine/Engine/Plugins/Runtime/Steam/SteamVR/SteamVR.uplugin
  do
    if [[ -f "${plugin}" ]]; then
      python3 - "${plugin}" <<'"'"'PY'"'"'
import json
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
data = json.loads(path.read_text())
data["EnabledByDefault"] = False
path.write_text(json.dumps(data, indent=2) + "\n")
PY
    fi
  done
}

disable_engine_vr_plugins
find /workspace/fsds -name "*.sh" -type f -exec chmod +x {} +
cd /workspace/fsds/AirSim
bash ./build.sh
uat=/home/ue4/UnrealEngine/Engine/Build/BatchFiles/RunUAT.sh
if [[ ! -x "${uat}" ]]; then
  uat=$(command -v RunUAT.sh)
fi
env "UE-SharedDataCachePath=/workspace/.unreal-ddc" UE_SharedDataCachePath=/workspace/.unreal-ddc "${uat}" BuildCookRun -project="/workspace/fsds/__UPROJECT_REL__" -noP4 -platform=Linux -clientconfig=Shipping -serverconfig=Shipping -cook -allmaps -iterativecooking -build -stage -pak -archive -archivedirectory=/workspace/out
'
BUILDER_COMMAND
)"
builder_command="${builder_command/__UPROJECT_REL__/${uproject#${assets_dir}/}}"

docker run --rm \
  -v /workspace/fsds \
  -v "${assets_dir}:/workspace/fsds-base:ro" \
  -v "${patch_file}:/workspace/fsds-lfs-assets.patch:ro" \
  -v "${REPO_ROOT}/artifacts/simulator:/workspace/out:rw" \
  -v fsds-simulator-ccache:/workspace/.ccache:rw \
  -v fsds-unreal-ddc:/workspace/.unreal-ddc:rw \
  -v fsds-simulator-saved:/workspace/fsds/UE4Project/Saved:rw \
  fsds/simulator-builder:local \
  bash -lc "${builder_command}"

if ! find "${REPO_ROOT}/artifacts/simulator" -type f -perm -111 -print -quit | grep -q .; then
  die "${EX_SOFTWARE}" "simulator packaging completed but no executable artifact was found"
fi

log "SIMULATOR_PACKAGED: ${REPO_ROOT}/artifacts/simulator"
