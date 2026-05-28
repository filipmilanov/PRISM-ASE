#!/usr/bin/env bash
set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

require_cmd curl
require_cmd md5sum
require_cmd rsync
require_cmd unzip

asset_url="${FSDS_ASSET_URL:-https://github.com/FS-Driverless/Formula-Student-Driverless-Simulator/releases/download/v2.2.0/backup_repo_with_large_files.zip}"
zip_path="${REPO_ROOT}/../fsds-lfs-assets.zip"
assets_dir="${REPO_ROOT}/third_party/fsds-lfs-assets"
md5_file="${REPO_ROOT}/third_party/fsds-lfs-assets.zip.md5"

needs_download=false

if [[ ! -s "${zip_path}" ]]; then
  log "FSDS_ASSETS_ZIP_MISSING: ${zip_path}"
  needs_download=true
elif [[ -f "${md5_file}" ]]; then
  expected="$(awk '{print $1}' "${md5_file}")"
  actual="$(md5sum "${zip_path}" | awk '{print $1}')"
  if [[ "${expected}" != "${actual}" ]]; then
    log "FSDS_ASSETS_MD5_MISMATCH: expected=${expected} actual=${actual}"
    needs_download=true
  else
    log "FSDS_ASSETS_MD5_OK: ${actual}"
  fi
else
  log "FSDS_ASSETS_MD5_MISSING: ${md5_file} — skipping integrity check, using existing zip"
fi

if [[ "${needs_download}" == "true" ]]; then
  log "FSDS_ASSETS_DOWNLOAD: url=${asset_url} dest=${zip_path}"
  curl -L --fail --show-error --progress-bar -o "${zip_path}" "${asset_url}"
  if [[ -f "${md5_file}" ]]; then
    expected="$(awk '{print $1}' "${md5_file}")"
    actual="$(md5sum "${zip_path}" | awk '{print $1}')"
    if [[ "${expected}" != "${actual}" ]]; then
      die "${EX_SOFTWARE}" "downloaded zip MD5 mismatch: expected=${expected} actual=${actual}"
    fi
    log "FSDS_ASSETS_DOWNLOAD_MD5_OK: ${actual}"
  fi
fi

# Make writable before overwriting (may be read-only from a previous run)
if [[ -d "${assets_dir}" ]]; then
  chmod -R u+w "${assets_dir}" 2>/dev/null || true
fi

rm -rf "${assets_dir}"
mkdir -p "${assets_dir}"
log "FSDS_ASSETS_UNZIP: ${zip_path} → ${assets_dir}"
unzip -oq "${zip_path}" -d "${assets_dir}"

uproject="$(find "${assets_dir}" -maxdepth 4 -name FSOnline.uproject -print -quit)"
if [[ -z "${uproject}" ]]; then
  die "${EX_PROPRIETARY}" "downloaded FSDS asset archive does not contain FSOnline.uproject"
fi

# Flatten: move contents of the top-level directory into assets_dir directly
top_dir="$(cd "$(dirname "${uproject}")/.." && pwd)"
if [[ "${top_dir}" != "${assets_dir}" ]]; then
  tmp_flat="$(mktemp -d)"
  trap 'rm -rf "${tmp_flat}"' EXIT
  mv "${top_dir}"/* "${tmp_flat}/" 2>/dev/null || true
  rm -rf "${assets_dir}"
  mv "${tmp_flat}" "${assets_dir}"
  trap - EXIT
fi

# Remove nested git pointers so asset tree stays clean
find "${assets_dir}" -name '.git' -type f -delete 2>/dev/null || true
find "${assets_dir}" -depth -name '.git' -type d -exec rm -rf {} + 2>/dev/null || true

if [[ ! -d "${assets_dir}/UE4Project/Content" ]]; then
  die "${EX_PROPRIETARY}" "FSDS assets staging completed but Content directory is still missing"
fi

# Enforce strict read-only access — no build step may modify the base
chmod -R a-w "${assets_dir}"

log "FSDS_ASSETS_READY: assets=${assets_dir} zip=${zip_path}"
