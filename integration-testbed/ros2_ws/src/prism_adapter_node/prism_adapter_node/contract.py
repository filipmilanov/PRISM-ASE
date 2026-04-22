from __future__ import annotations

import json
import os
from pathlib import Path


def _candidate_paths() -> list[Path]:
    candidates: list[Path] = []
    configured = os.environ.get("PRISM_PROTOCOL_CONTRACT_PATH")
    if configured:
        candidates.append(Path(configured))

    candidates.append(Path("/opt/prism/contracts/protocol.json"))
    candidates.append(Path(__file__).resolve().parents[4] / "contracts" / "protocol.json")
    return candidates


def load_contract() -> dict:
    for path in _candidate_paths():
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    tried = ", ".join(str(path) for path in _candidate_paths())
    raise FileNotFoundError(f"Unable to locate protocol contract. Tried: {tried}")
