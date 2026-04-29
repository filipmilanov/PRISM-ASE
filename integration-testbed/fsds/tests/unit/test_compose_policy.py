from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[2]


def render_compose(*args: str) -> str:
    result = subprocess.run(
        ["docker", "compose", *args, "config"],
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=True,
    )
    return result.stdout


def test_ci_bridge_does_not_use_host_networking():
    config = render_compose(
        "--env-file",
        "compose/env/ci-bridge.env",
        "-f",
        "compose/docker-compose.yml",
        "-f",
        "compose/docker-compose.ci.yml",
        "-f",
        "compose/docker-compose.ci-bridge.yml",
        "--profile",
        "ci-bridge",
    )
    assert "network_mode: host" not in config
    assert "fsds-ci-bridge_default" in config


def test_default_uses_host_networking():
    config = render_compose(
        "--env-file",
        "compose/env/default.env",
        "-f",
        "compose/docker-compose.yml",
        "--profile",
        "default",
    )
    assert "network_mode: host" in config


def test_default_simulator_uses_nvidia_runtime():
    config = render_compose(
        "--env-file",
        "compose/env/default.env",
        "-f",
        "compose/docker-compose.yml",
        "--profile",
        "default",
    )
    assert "runtime: nvidia" in config
