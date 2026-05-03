import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_device_cli_contract_is_documented() -> None:
    cli = read("src/cli.ts")
    assert "--device <path>" in cli
    assert "/dev/input/js0" in cli


def test_deno_tasks_cover_manual_validation_paths() -> None:
    deno = json.loads((ROOT / "deno.json").read_text(encoding="utf-8"))
    tasks = deno["tasks"]
    assert "test-manual" in tasks
    assert "probe-gamepad" in tasks
    assert "dry-run" in tasks
