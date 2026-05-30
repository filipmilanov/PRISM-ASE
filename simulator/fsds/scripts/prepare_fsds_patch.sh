#!/usr/bin/env bash

prepare_fsds_patch() {
  local fsds_root="${1:-${REPO_ROOT}/third_party/fsds}"
  local assets_dir="${2:-${REPO_ROOT}/third_party/fsds-lfs-assets}"
  local patch_file="${3:-${REPO_ROOT}/third_party/fsds-lfs-assets.patch}"

  if [[ -d "${fsds_root}" ]]; then
    [[ -d "${assets_dir}" ]] || die "${EX_PROPRIETARY}" "FSDS base assets are missing at ${assets_dir}; cannot regenerate ${patch_file}"
    require_cmd cmp
    require_cmd diff
    require_cmd find
    require_cmd sort

    local tmp_patch
    tmp_patch="$(mktemp "${patch_file}.tmp.XXXXXX")"
    : > "${tmp_patch}"

    local rel source_file base_file status
    while IFS= read -r rel; do
      source_file="${fsds_root}/${rel}"
      base_file="${assets_dir}/${rel}"
      if [[ -f "${base_file}" ]] && cmp -s "${base_file}" "${source_file}"; then
        continue
      fi

      printf 'diff -ruN fsds-lfs-assets/%s fsds/%s\n' "${rel}" "${rel}" >> "${tmp_patch}"
      status=0
      if [[ -f "${base_file}" ]]; then
        diff -u --label "fsds-lfs-assets/${rel}" --label "fsds/${rel}" "${base_file}" "${source_file}" >> "${tmp_patch}" || status=$?
      else
        diff -u --label "fsds-lfs-assets/${rel}" --label "fsds/${rel}" /dev/null "${source_file}" >> "${tmp_patch}" || status=$?
      fi
      if [[ "${status}" -gt 1 ]]; then
        rm -f "${tmp_patch}"
        die "${EX_SOFTWARE}" "failed to regenerate FSDS patch for ${rel}"
      fi
    done < <(cd "${fsds_root}" && find . -type f -printf '%P\n' | sort)

    mv "${tmp_patch}" "${patch_file}"
    log "FSDS_PATCH_REGENERATED: ${patch_file}"
  elif [[ -f "${patch_file}" ]]; then
    log "FSDS_PATCH_CACHED: fsds/ missing, using existing ${patch_file}"
  else
    die "${EX_SOFTWARE}" "FSDS patch missing at ${patch_file} and editable fsds source missing at ${fsds_root}"
  fi
}
