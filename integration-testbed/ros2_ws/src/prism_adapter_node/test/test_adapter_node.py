from __future__ import annotations

import threading
from pathlib import Path

import pytest
import rclpy
from prism_msgs.srv import DescribeParameters, GetParameters, SetParameters
from rcl_interfaces.msg import FloatingPointRange, ParameterDescriptor, ParameterType, ParameterValue
from rcl_interfaces.msg import Parameter as ParameterMsg
from rclpy.executors import MultiThreadedExecutor
from rclpy.node import Node

from prism_adapter_node.adapter_node import AdapterNode


CONTRACT_PATH = Path(__file__).resolve().parents[4] / "contracts" / "protocol.json"


@pytest.fixture(scope="module", autouse=True)
def rclpy_context():
    rclpy.init()
    yield
    rclpy.shutdown()


@pytest.fixture()
def adapter_stack(monkeypatch):
    monkeypatch.setenv("PRISM_API_KEY", "")
    monkeypatch.setenv("PRISM_PROTOCOL_CONTRACT_PATH", str(CONTRACT_PATH))

    backend = Node("pure_pursuit_controller")
    backend.declare_parameter(
        "lookahead",
        10.0,
        ParameterDescriptor(
            name="lookahead",
            type=ParameterType.PARAMETER_DOUBLE,
            floating_point_range=[
                FloatingPointRange(from_value=0.5, to_value=20.0, step=0.0)
            ],
        ),
    )
    backend.declare_parameter(
        "track_path",
        "/tmp/track.json",
        ParameterDescriptor(
            name="track_path",
            type=ParameterType.PARAMETER_STRING,
            read_only=True,
        ),
    )

    adapter = AdapterNode()
    client_node = Node("adapter_test_client")

    executor = MultiThreadedExecutor(num_threads=4)
    executor.add_node(backend)
    executor.add_node(adapter.node)
    executor.add_node(client_node)

    spin_thread = threading.Thread(target=executor.spin, daemon=True)
    spin_thread.start()

    yield backend, adapter, client_node

    adapter.destroy_node()
    client_node.destroy_node()
    backend.destroy_node()
    executor.shutdown()
    spin_thread.join(timeout=2.0)


def _call_service(client, request, timeout_sec: float = 2.0):
    assert client.wait_for_service(timeout_sec=timeout_sec)
    future = client.call_async(request)
    event = threading.Event()
    future.add_done_callback(lambda _: event.set())
    assert event.wait(timeout_sec)
    assert future.exception() is None
    return future.result()


def test_set_parameters_success_round_trip(adapter_stack) -> None:
    backend, _adapter, client_node = adapter_stack
    client = client_node.create_client(SetParameters, "/prism/adapter/set_parameters")
    request = SetParameters.Request()
    request.auth_token = ""
    request.parameters = [
        ParameterMsg(
            name="lookahead",
            value=ParameterValue(type=ParameterType.PARAMETER_DOUBLE, double_value=1.8),
        )
    ]

    response = _call_service(client, request)

    assert response.results[0].successful is True
    assert response.results[0].reason == ""
    assert backend.get_parameter("lookahead").value == 1.8


def test_set_parameters_rejects_type_mismatch(adapter_stack) -> None:
    backend, _adapter, client_node = adapter_stack
    original = backend.get_parameter("lookahead").value
    client = client_node.create_client(SetParameters, "/prism/adapter/set_parameters")
    request = SetParameters.Request()
    request.auth_token = ""
    request.parameters = [
        ParameterMsg(
            name="lookahead",
            value=ParameterValue(type=ParameterType.PARAMETER_INTEGER, integer_value=1),
        )
    ]

    response = _call_service(client, request)

    assert response.results[0].successful is False
    assert response.results[0].reason == "type_mismatch: lookahead expects double, got integer"
    assert backend.get_parameter("lookahead").value == original


def test_get_and_describe_return_index_aligned_errors(adapter_stack) -> None:
    _backend, _adapter, client_node = adapter_stack

    get_client = client_node.create_client(GetParameters, "/prism/adapter/get_parameters")
    get_request = GetParameters.Request()
    get_request.auth_token = ""
    get_request.names = ["lookahead", "missing_param"]
    get_response = _call_service(get_client, get_request)

    assert get_response.errors[0] == ""
    assert get_response.parameters[0].name == "lookahead"
    assert get_response.parameters[0].value.type == ParameterType.PARAMETER_DOUBLE
    assert get_response.errors[1] == "unknown_parameter: missing_param is not declared"
    assert get_response.parameters[1].name == "missing_param"
    assert get_response.parameters[1].value.type == ParameterType.PARAMETER_NOT_SET

    describe_client = client_node.create_client(
        DescribeParameters, "/prism/adapter/describe_parameters"
    )
    describe_request = DescribeParameters.Request()
    describe_request.auth_token = ""
    describe_request.names = ["track_path", "missing_param"]
    describe_response = _call_service(describe_client, describe_request)

    assert describe_response.errors[0] == ""
    assert describe_response.descriptors[0].name == "track_path"
    assert describe_response.descriptors[0].read_only is True
    assert describe_response.errors[1] == "unknown_parameter: missing_param is not declared"
    assert describe_response.descriptors[1].name == "missing_param"


def test_destroy_node_cancels_backend_monitor_timer() -> None:
    class FakeTimer:
        def __init__(self) -> None:
            self.cancelled = False

        def cancel(self) -> None:
            self.cancelled = True

    class FakeNode:
        def __init__(self) -> None:
            self.destroyed_timer = None
            self.destroyed = False

        def destroy_timer(self, timer) -> None:
            self.destroyed_timer = timer

        def destroy_node(self) -> None:
            self.destroyed = True

    adapter = AdapterNode.__new__(AdapterNode)
    timer = FakeTimer()
    node = FakeNode()
    adapter._backend_monitor_timer = timer
    adapter.node = node

    adapter.destroy_node()

    assert timer.cancelled is True
    assert node.destroyed_timer is timer
    assert adapter._backend_monitor_timer is None
    assert node.destroyed is True
