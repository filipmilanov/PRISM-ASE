import os

import pytest

from tests.helpers import KEYSTORE_DIR, compose_command, ensure_env_file, run_command


@pytest.fixture(scope="session")
def enable_sros2() -> bool:
    return os.environ.get("PRISM_ENABLE_SROS2", "") == "1"


@pytest.fixture(scope="session", autouse=True)
def compose_stack(enable_sros2: bool) -> None:
    ensure_env_file()
    if enable_sros2 and not KEYSTORE_DIR.exists():
        run_command(["./sros2/generate_keystore.sh"])

    run_command(compose_command("build", enable_sros2=enable_sros2))
    run_command(compose_command("up", "-d", "--wait", enable_sros2=enable_sros2))

    yield

    run_command(compose_command("down", "-v", enable_sros2=enable_sros2), check=False)


@pytest.fixture(scope="session")
def compose_mode(enable_sros2: bool) -> str:
    return "secured" if enable_sros2 else "unsecured"
