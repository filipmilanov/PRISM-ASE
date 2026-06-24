"""Integration: parameter write/read round-trip through the full PRISM stack.

SKELETON — documents the intended shape of an integration test. It is skipped
until the rewritten ros2-dv-stack compose topology and a Zenoh Python client
fixture are wired up (see README.md). Once enabled, it must run with NO host-side
ROS 2: assertions on the ROS 2 side go through `docker compose exec`.

Covered behaviour:
  * write path:  client --(SetParameters)--> Zenoh --> adapter --> ROS 2
  * read path:   ROS 2 --> adapter --(GetParameters)--> Zenoh --> client
  * validation:  out-of-range write is rejected end-to-end, backend unchanged
"""

from __future__ import annotations

import subprocess

import pytest

# Real values from the application/contract.
CONTROLLER_NODE = "/dv_path_follower"
PARAM_NAME = "target_speed_mps"  # double, min 0 (see frontend parameterCatalog.ts)
IN_RANGE_VALUE = 5.5
OUT_OF_RANGE_VALUE = -1.0  # below the min:0 bound -> must be rejected

pytestmark = pytest.mark.skip(reason="awaiting rewritten ros2-dv-stack compose + zenoh client fixture")


# --- Fixtures (intended shape) ------------------------------------------------

@pytest.fixture(scope="session")
def prism_stack():
    """Bring the full stack up via Compose, wait until ready, tear down after."""
    # subprocess.run(["docker", "compose", "-f", "ros2-dv-stack/docker-compose.yml", "up", "-d"], check=True)
    # _wait_until_adapter_services_advertised_on_zenoh(timeout=60)
    yield
    # subprocess.run(["docker", "compose", "-f", "ros2-dv-stack/docker-compose.yml", "down", "-v"], check=True)


@pytest.fixture
def zenoh_client(prism_stack):
    """A Zenoh session for calling GetParameters/SetParameters and subscribing."""
    # session = zenoh.open(zenoh.Config.from_file("ros2-dv-stack/config/client.json5"))
    # yield ParameterServiceClient(session, contract=load_protocol_json())
    # session.close()
    raise NotImplementedError


# --- Helpers ------------------------------------------------------------------

def backend_param(node: str, name: str) -> str:
    """Ground truth: read a parameter directly on the ROS 2 side, in-container."""
    out = subprocess.run(
        [
            "docker", "compose", "-f", "ros2-dv-stack/docker-compose.yml",
            "exec", "-T", "adapter", "bash", "-lc",
            f"source /opt/ros/humble/setup.bash && ros2 param get {node} {name}",
        ],
        capture_output=True, text=True, check=True,
    )
    return out.stdout.strip()


# --- Tests --------------------------------------------------------------------

def test_write_path_reaches_ros2_backend(zenoh_client):
    result = zenoh_client.set_parameter(PARAM_NAME, IN_RANGE_VALUE)
    assert result.successful is True
    assert f"{IN_RANGE_VALUE}" in backend_param(CONTROLLER_NODE, PARAM_NAME)


def test_read_path_reflects_backend_value(zenoh_client):
    values = zenoh_client.get_parameters([PARAM_NAME])
    assert values[PARAM_NAME] == pytest.approx(IN_RANGE_VALUE)


def test_out_of_range_write_is_rejected_end_to_end(zenoh_client):
    before = backend_param(CONTROLLER_NODE, PARAM_NAME)
    result = zenoh_client.set_parameter(PARAM_NAME, OUT_OF_RANGE_VALUE)
    assert result.successful is False           # adapter validates and refuses
    assert backend_param(CONTROLLER_NODE, PARAM_NAME) == before  # unchanged
