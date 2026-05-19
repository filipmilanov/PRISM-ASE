import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]


def compose_config() -> dict:
    rendered = subprocess.check_output(
        [
            "docker",
            "compose",
            "-f",
            "compose/docker-compose.yml",
            "--profile",
            "manual-ci",
            "config",
            "--format",
            "json",
        ],
        cwd=ROOT,
        text=True,
    )
    return json.loads(rendered)


def test_manual_ci_compose_renders() -> None:
    config = compose_config()
    assert "manual-controller-dry-run" in config["services"]


def test_manual_controller_is_not_privileged() -> None:
    config = compose_config()
    service = config["services"]["manual-controller-dry-run"]
    assert service.get("privileged") is not True


def test_remote_api_binds_loopback_config() -> None:
    text = (ROOT / "config/zenoh-remote-api.json5").read_text(encoding="utf-8")
    assert 'websocket_port: "127.0.0.1:10000"' in text
    assert 'endpoints: ["tcp/127.0.0.1:7447"]' in text
