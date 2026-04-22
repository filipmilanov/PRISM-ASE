#!/usr/bin/env python3

from __future__ import annotations

import sys
import time
import json
import os
from pathlib import Path

import rclpy
from rcl_interfaces.msg import Parameter, ParameterType, ParameterValue
from rcl_interfaces.srv import DescribeParameters, GetParameters, SetParameters
from rclpy.node import Node


TARGET_PARAMETER_SERVICES = {
    "/pure_pursuit_controller/describe_parameters",
    "/pure_pursuit_controller/get_parameters",
    "/pure_pursuit_controller/set_parameters",
}
PROBE_BUDGET_SEC = 2.5
CALL_TIMEOUT_SEC = 0.5
RETRY_DELAY_SEC = 0.1


def _load_contract() -> dict:
    candidates: list[Path] = []
    configured = os.environ.get("PRISM_PROTOCOL_CONTRACT_PATH")
    if configured:
        candidates.append(Path(configured))
    candidates.append(Path("/opt/prism/contracts/protocol.json"))
    candidates.append(Path(__file__).resolve().parents[2] / "contracts" / "protocol.json")
    for path in candidates:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    tried = ", ".join(str(path) for path in candidates)
    raise FileNotFoundError(f"Unable to locate protocol contract. Tried: {tried}")


def main() -> int:
    deadline = time.monotonic() + PROBE_BUDGET_SEC
    rclpy.init()
    node = Node("prism_adapter_healthcheck")
    contract = _load_contract()
    try:
        _probe_until_ready(node, deadline, contract)
    except RuntimeError as exc:
        node.get_logger().error(str(exc))
        return 1
    finally:
        node.destroy_node()
        rclpy.shutdown()
    return 0


def _probe_until_ready(
    node: Node,
    deadline: float,
    contract: dict,
    *,
    clock=time.monotonic,
    sleeper=time.sleep,
) -> None:
    last_error: RuntimeError | None = None
    while True:
        try:
            _probe_once(node, deadline, contract)
            return
        except RuntimeError as exc:
            last_error = exc
            remaining = deadline - clock()
            if remaining <= 0.0:
                raise last_error
            sleeper(min(RETRY_DELAY_SEC, remaining))


def _probe_once(node: Node, deadline: float, contract: dict) -> None:
    _assert_services_present(node, set(contract["services"].values()))
    _assert_services_present(node, TARGET_PARAMETER_SERVICES)
    lookahead_value = _call_get_parameters(node, deadline)
    _call_describe_parameters(node, deadline)
    _call_set_parameters(node, lookahead_value, deadline)


def _assert_services_present(node: Node, expected: set[str]) -> None:
    available = {name for name, _types in node.get_service_names_and_types()}
    missing = sorted(expected - available)
    if missing:
        raise RuntimeError(f"missing services: {', '.join(missing)}")


def _call_get_parameters(node: Node, deadline: float) -> float:
    client = node.create_client(GetParameters, "/pure_pursuit_controller/get_parameters")
    _wait_for_service(client, deadline)
    request = GetParameters.Request()
    request.names = ["lookahead"]
    response = _call(node, client, request, deadline)
    if len(response.values) != 1 or response.values[0].type != ParameterType.PARAMETER_DOUBLE:
        raise RuntimeError("target get_parameters did not return lookahead as a double")
    return response.values[0].double_value


def _call_describe_parameters(node: Node, deadline: float) -> None:
    client = node.create_client(
        DescribeParameters, "/pure_pursuit_controller/describe_parameters"
    )
    _wait_for_service(client, deadline)
    request = DescribeParameters.Request()
    request.names = ["lookahead"]
    response = _call(node, client, request, deadline)
    if len(response.descriptors) != 1 or response.descriptors[0].name not in {"", "lookahead"}:
        raise RuntimeError("target describe_parameters did not return lookahead")


def _call_set_parameters(node: Node, current_value: float, deadline: float) -> None:
    client = node.create_client(SetParameters, "/pure_pursuit_controller/set_parameters")
    _wait_for_service(client, deadline)
    request = SetParameters.Request()
    request.parameters = [
        Parameter(
            name="lookahead",
            value=ParameterValue(
                type=ParameterType.PARAMETER_DOUBLE,
                double_value=float(current_value),
            ),
        )
    ]
    response = _call(node, client, request, deadline)
    if len(response.results) != 1 or not response.results[0].successful:
        raise RuntimeError("target set_parameters did not succeed")


def _wait_for_service(client, deadline: float) -> None:
    timeout_sec = min(CALL_TIMEOUT_SEC, max(0.0, deadline - time.monotonic()))
    if timeout_sec <= 0.0 or not client.wait_for_service(timeout_sec=timeout_sec):
        raise RuntimeError(f"service {client.srv_name} unavailable")


def _call(node: Node, client, request, deadline: float):
    timeout_sec = min(CALL_TIMEOUT_SEC, max(0.0, deadline - time.monotonic()))
    if timeout_sec <= 0.0:
        raise RuntimeError(f"deadline exceeded before calling {client.srv_name}")
    future = client.call_async(request)
    rclpy.spin_until_future_complete(node, future, timeout_sec=timeout_sec)
    if not future.done():
        raise RuntimeError(f"service {client.srv_name} timed out")
    if future.exception() is not None:
        raise RuntimeError(f"service {client.srv_name} failed: {future.exception()}")
    return future.result()


if __name__ == "__main__":
    sys.exit(main())
