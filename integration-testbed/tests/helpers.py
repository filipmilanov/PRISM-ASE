from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path


TESTS_DIR = Path(__file__).resolve().parent
TESTBED_DIR = TESTS_DIR.parent
ENV_FILE = TESTBED_DIR / ".env"
ENV_EXAMPLE_FILE = TESTBED_DIR / ".env.example"
KEYSTORE_DIR = TESTBED_DIR / "sros2" / "keystore"
CONTRACT_FILE = TESTBED_DIR / "contracts" / "protocol.json"


def sros2_enabled_from_env() -> bool:
    return os.environ.get("PRISM_ENABLE_SROS2", "") == "1"


def compose_base_cmd(enable_sros2: bool | None) -> list[str]:
    enabled = sros2_enabled_from_env() if enable_sros2 is None else enable_sros2
    base = ["docker", "compose"]
    if not enabled:
        base.extend(["-f", "docker-compose.yml"])
    return base


def env_for_subprocess() -> dict[str, str]:
    env = os.environ.copy()
    env.setdefault("COMPOSE_BAKE", "false")
    env.setdefault("DOCKER_BUILDKIT", "1")
    return env


def run_command(
    cmd: list[str],
    *,
    cwd: Path = TESTBED_DIR,
    check: bool = True,
    capture_output: bool = True,
    env: dict[str, str] | None = None,
    timeout: float | None = None,
) -> subprocess.CompletedProcess[str]:
    completed = subprocess.run(
        cmd,
        cwd=cwd,
        env=env or env_for_subprocess(),
        text=True,
        capture_output=capture_output,
        check=False,
        timeout=timeout,
    )
    if check and completed.returncode != 0:
        raise AssertionError(
            "command failed:\n"
            f"$ {' '.join(cmd)}\n"
            f"exit code: {completed.returncode}\n"
            f"stdout:\n{completed.stdout}\n"
            f"stderr:\n{completed.stderr}"
        )
    return completed


def compose_command(*args: str, enable_sros2: bool | None = None) -> list[str]:
    return [*compose_base_cmd(enable_sros2), *args]


def compose_exec(
    service: str,
    *args: str,
    enable_sros2: bool | None = None,
    timeout: float | None = None,
    check: bool = True,
) -> subprocess.CompletedProcess[str]:
    return run_command(
        compose_command("exec", "-T", service, *args, enable_sros2=enable_sros2),
        timeout=timeout,
        check=check,
    )


def decode_json_lines(stdout: str) -> list[object]:
    decoded: list[object] = []
    for line in stdout.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped[0] not in "{[":
            continue
        decoded.append(json.loads(stripped))
    return decoded


def ensure_env_file() -> None:
    if ENV_FILE.exists():
        return
    shutil.copyfile(ENV_EXAMPLE_FILE, ENV_FILE)


def load_protocol_contract() -> dict:
    return json.loads(CONTRACT_FILE.read_text(encoding="utf-8"))


def protocol_topic(name: str) -> str:
    return str(load_protocol_contract()["topics"][name])


def protocol_service(name: str) -> str:
    return str(load_protocol_contract()["services"][name])


def wait_for_zenoh_cli(
    *args: str,
    expected_returncodes: tuple[int, ...] = (0,),
    attempts: int = 10,
    delay_seconds: float = 1.0,
    timeout: float = 30,
) -> subprocess.CompletedProcess[str]:
    last_result: subprocess.CompletedProcess[str] | None = None
    for attempt in range(attempts):
        result = compose_exec("zenoh-cli", "/usr/local/bin/zenoh-cli", *args, timeout=timeout, check=False)
        if result.returncode in expected_returncodes:
            return result
        combined_output = f"{result.stdout}\n{result.stderr}"
        if "no reply received" not in combined_output and "returned no receiver" not in combined_output:
            break
        last_result = result
        if attempt < attempts - 1:
            time.sleep(delay_seconds)
    assert last_result is not None
    raise AssertionError(
        "zenoh-cli command did not become ready:\n"
        f"$ /usr/local/bin/zenoh-cli {' '.join(args)}\n"
        f"exit code: {last_result.returncode}\n"
        f"stdout:\n{last_result.stdout}\n"
        f"stderr:\n{last_result.stderr}"
    )
