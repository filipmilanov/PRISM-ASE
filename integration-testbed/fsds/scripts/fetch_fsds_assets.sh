#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

require_cmd curl
require_cmd rsync
require_cmd unzip

asset_url="${FSDS_ASSET_URL:-https://github.com/FS-Driverless/Formula-Student-Driverless-Simulator/releases/download/v2.2.0/backup_repo_with_large_files.zip}"
fsds_root="${FSDS_SOURCE_DIR:-${REPO_ROOT}/third_party/fsds}"
cache_dir="${FSDS_ASSET_CACHE_DIR:-/tmp/fsds-assets}"
zip_path="${FSDS_ASSET_ZIP:-${cache_dir}/backup_repo_with_large_files.zip}"
extract_dir="${cache_dir}/extract"

if [[ ! -e "${fsds_root}/.git" ]]; then
  die "${EX_PROPRIETARY}" "FSDS checkout missing at ${fsds_root}; add/update the submodule before fetching assets"
fi

mkdir -p "${cache_dir}"

if [[ ! -s "${zip_path}" ]]; then
  log "FSDS_ASSETS_DOWNLOAD: url=${asset_url} dest=${zip_path}"
  curl -L --fail --show-error --progress-bar -o "${zip_path}" "${asset_url}"
else
  log "FSDS_ASSETS_DOWNLOAD: using existing ${zip_path}"
fi

rm -rf "${extract_dir}"
mkdir -p "${extract_dir}"
log "FSDS_ASSETS_UNZIP: ${zip_path}"
unzip -oq "${zip_path}" -d "${extract_dir}"

uproject="$(find "${extract_dir}" -maxdepth 4 -name FSOnline.uproject -print -quit)"
if [[ -z "${uproject}" ]]; then
  die "${EX_PROPRIETARY}" "downloaded FSDS asset archive does not contain FSOnline.uproject"
fi
asset_root="$(cd "$(dirname "${uproject}")/.." && pwd)"

if [[ ! -d "${asset_root}/UE4Project" ]] || [[ ! -d "${asset_root}/AirSim" ]]; then
  die "${EX_PROPRIETARY}" "downloaded FSDS asset archive has unexpected layout at ${asset_root}"
fi

log "FSDS_ASSETS_OVERLAY: src=${asset_root} dest=${fsds_root}"
rsync -rltD --no-owner --no-group --info=stats1 \
  --exclude '.git/' \
  --exclude '.git' \
  --exclude '*/.git' \
  --exclude '*/.git/' \
  --exclude 'UE4Project/Binaries/' \
  --exclude 'UE4Project/Intermediate/' \
  --exclude 'UE4Project/Plugins/AirSim/Binaries/' \
  --exclude 'UE4Project/Plugins/AirSim/Intermediate/' \
  "${asset_root}/" "${fsds_root}/"

find "${fsds_root}" -path "${fsds_root}/.git" -prune -o -name '*.sh' -type f -exec chmod +x {} +

if [[ ! -f "${fsds_root}/UE4Project/Plugins/AirSim/Source/AirLib/include/common/AirSimSettings.hpp" ]]; then
  die "${EX_PROPRIETARY}" "FSDS assets overlay completed but AirSim headers are still missing"
fi

log "FSDS_ASSETS_READY: source=${fsds_root} cache=${cache_dir}"
