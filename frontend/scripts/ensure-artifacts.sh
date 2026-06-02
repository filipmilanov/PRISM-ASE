#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Blueprint: rebuild if source is newer than compiled .rbl, or if .rbl is missing.
BLUEPRINT_SRC="${ROOT_DIR}/public/blueprints/build_layout.py"
BLUEPRINT_OUT="${ROOT_DIR}/public/blueprints/layout.rbl"
if [[ -f "${BLUEPRINT_SRC}" ]]; then
  if [[ ! -f "${BLUEPRINT_OUT}" ]] || [[ "${BLUEPRINT_SRC}" -nt "${BLUEPRINT_OUT}" ]]; then
    echo "[ensure-artifacts] Blueprint source changed, rebuilding..."
    if python3 -c "import rerun.blueprint" 2>/dev/null; then
      python3 "${BLUEPRINT_SRC}" --output "${BLUEPRINT_OUT}"
    else
      echo "[ensure-artifacts] WARNING: rerun-sdk not installed, using stale blueprint." >&2
      echo "[ensure-artifacts] Install with: pip install rerun-sdk" >&2
    fi
  fi
fi

# WASM encoder: rebuild if Rust source is newer than compiled .wasm.
WASM_SRC="${ROOT_DIR}/src/components/telemetry-view/rerun/wasm/encoder/src/lib.rs"
WASM_OUT="${ROOT_DIR}/src/components/telemetry-view/rerun/wasm/prism_rerun_wasm_encoder_bg.wasm"
if [[ -f "${WASM_SRC}" ]]; then
  if [[ ! -f "${WASM_OUT}" ]] || [[ "${WASM_SRC}" -nt "${WASM_OUT}" ]]; then
    echo "[ensure-artifacts] WASM encoder source changed, rebuilding..."
    if command -v wasm-pack >/dev/null 2>&1; then
      cd "${ROOT_DIR}" && npm run wasm:build
    else
      echo "[ensure-artifacts] WARNING: wasm-pack not installed, using stale WASM." >&2
      echo "[ensure-artifacts] Install with: cargo install wasm-pack" >&2
    fi
  fi
fi
