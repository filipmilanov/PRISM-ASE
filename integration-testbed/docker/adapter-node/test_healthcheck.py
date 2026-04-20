from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path


def load_healthcheck_module(monkeypatch):
    rclpy = types.ModuleType("rclpy")
    rclpy.init = lambda: None
    rclpy.shutdown = lambda: None
    rclpy.spin_until_future_complete = lambda *args, **kwargs: None

    rclpy_node = types.ModuleType("rclpy.node")
    rclpy_node.Node = type("Node", (), {})

    parameter_type = type("ParameterType", (), {"PARAMETER_DOUBLE": 3})
    rcl_interfaces_msg = types.ModuleType("rcl_interfaces.msg")
    rcl_interfaces_msg.Parameter = type("Parameter", (), {})
    rcl_interfaces_msg.ParameterType = parameter_type
    rcl_interfaces_msg.ParameterValue = type("ParameterValue", (), {})

    def _request_type(name: str):
        return type(name, (), {})

    rcl_interfaces_srv = types.ModuleType("rcl_interfaces.srv")
    rcl_interfaces_srv.DescribeParameters = type(
        "DescribeParameters",
        (),
        {"Request": _request_type("DescribeParametersRequest")},
    )
    rcl_interfaces_srv.GetParameters = type(
        "GetParameters",
        (),
        {"Request": _request_type("GetParametersRequest")},
    )
    rcl_interfaces_srv.SetParameters = type(
        "SetParameters",
        (),
        {"Request": _request_type("SetParametersRequest")},
    )

    monkeypatch.setitem(sys.modules, "rclpy", rclpy)
    monkeypatch.setitem(sys.modules, "rclpy.node", rclpy_node)
    monkeypatch.setitem(sys.modules, "rcl_interfaces.msg", rcl_interfaces_msg)
    monkeypatch.setitem(sys.modules, "rcl_interfaces.srv", rcl_interfaces_srv)

    module_path = Path(__file__).with_name("healthcheck.py")
    spec = importlib.util.spec_from_file_location("adapter_healthcheck_test", module_path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_probe_until_ready_retries_until_probe_succeeds(monkeypatch) -> None:
    healthcheck = load_healthcheck_module(monkeypatch)

    attempts = {"count": 0}
    now = {"value": 0.0}

    def fake_probe_once(_node, _deadline, _contract) -> None:
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise RuntimeError("missing services")

    def fake_clock() -> float:
        return now["value"]

    def fake_sleep(delay: float) -> None:
        now["value"] += delay

    monkeypatch.setattr(healthcheck, "_probe_once", fake_probe_once)

    healthcheck._probe_until_ready(
        object(),
        0.25,
        {"services": {}},
        clock=fake_clock,
        sleeper=fake_sleep,
    )

    assert attempts["count"] == 3
    assert now["value"] == 0.2


def test_probe_until_ready_raises_last_error_when_deadline_expires(monkeypatch) -> None:
    healthcheck = load_healthcheck_module(monkeypatch)

    attempts = {"count": 0}
    now = {"value": 0.0}

    def fake_probe_once(_node, _deadline, _contract) -> None:
        attempts["count"] += 1
        raise RuntimeError("still starting")

    def fake_clock() -> float:
        return now["value"]

    def fake_sleep(delay: float) -> None:
        now["value"] += delay

    monkeypatch.setattr(healthcheck, "_probe_once", fake_probe_once)

    try:
        healthcheck._probe_until_ready(
            object(),
            0.15,
            {"services": {}},
            clock=fake_clock,
            sleeper=fake_sleep,
        )
    except RuntimeError as exc:
        assert str(exc) == "still starting"
    else:
        raise AssertionError("expected RuntimeError when the probe budget expires")

    assert attempts["count"] == 3
    assert now["value"] == 0.15
