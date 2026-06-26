"""Integration: telemetry topic delivery over Zenoh, plus secured (SROS2) mode.

SKELETON — documents the intended shape of the topic-delivery integration tests
from the wiki Test Plan ("Integration Tests" → topic delivery + secured mode).
Skipped until the rewritten ros2-dv-stack compose topology and a Zenoh Python
client fixture exist (see README.md). Like the parameter round-trip, it must run
with NO host-side ROS 2: the stack is published into from the ROS 2 side via
`docker compose exec`, and the host asserts on what arrives over Zenoh.

Covered behaviour:
  * carstate (odometry) is delivered to a Zenoh subscriber as the sim runs
  * cones / global path are delivered on their contract key expressions
  * the same delivery holds with SROS2 enabled (secured mode)
"""

from __future__ import annotations

import json
import pathlib

import pytest

# The single source of truth for key expressions — the same artifact the frontend
# consumes (asserted in tests/frontend/shared/protocolContract.test.ts).
CONTRACT = pathlib.Path("ros2-dv-stack/contracts/protocol.json")

# Topics whose delivery this suite proves end-to-end over Zenoh.
ODOM_TOPIC = "/fsds/testing_only/odom"
GLOBAL_PATH_TOPIC = "/paths/global_path"

pytestmark = pytest.mark.skip(
    reason="awaiting rewritten ros2-dv-stack compose + zenoh client fixture"
)


def key_expr(topic: str) -> str:
    """Resolve a topic's Zenoh key expression from the shipped contract."""
    contract = json.loads(CONTRACT.read_text())
    return contract["zenoh"]["topics"][topic]


@pytest.fixture(params=["unsecured", "secured"])
def prism_stack(request):
    """Bring the stack up in both unsecured and SROS2-secured modes."""
    # mode = request.param
    # compose_up(profile=mode); wait_until_topics_advertised(timeout=60)
    yield request.param
    # compose_down()


@pytest.fixture
def zenoh_subscriber(prism_stack):
    """A Zenoh session that can subscribe to contract key expressions."""
    raise NotImplementedError


def test_carstate_is_delivered_over_zenoh(zenoh_subscriber):
    samples = zenoh_subscriber.collect(key_expr(ODOM_TOPIC), count=5, timeout=10)
    assert len(samples) >= 5
    # A decoded Odometry has the doubly-nested pose the frontend normalizer expects.
    first = samples[0]
    assert "pose" in first and "pose" in first["pose"]


def test_global_path_is_delivered_after_optimization(zenoh_subscriber):
    sample = zenoh_subscriber.collect_one(key_expr(GLOBAL_PATH_TOPIC), timeout=10)
    assert sample is not None
    assert len(sample["poses"]) > 0


def test_delivery_holds_in_secured_mode(prism_stack, zenoh_subscriber):
    # Parametrized over secured/unsecured: delivery must not depend on the mode.
    samples = zenoh_subscriber.collect(key_expr(ODOM_TOPIC), count=1, timeout=10)
    assert samples, f"no carstate delivered in {prism_stack} mode"
