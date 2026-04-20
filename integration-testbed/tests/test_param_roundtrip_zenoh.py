from __future__ import annotations

from tests.helpers import compose_exec, decode_json_lines, protocol_topic, wait_for_zenoh_cli


def test_param_roundtrip_zenoh() -> None:
    subscribe = wait_for_zenoh_cli(
        "subscribe",
        "--topic",
        protocol_topic("cones"),
        "--count",
        "1",
    )
    messages = decode_json_lines(subscribe.stdout)
    assert len(messages) == 1
    first_message = messages[0]
    assert isinstance(first_message, dict)
    cones = first_message.get("cones")
    assert isinstance(cones, list)
    assert len(cones) >= 20
    for cone in cones:
        assert isinstance(cone, dict)
        assert cone.get("color") in {0, 1, 2, 3, 4}

    set_param = wait_for_zenoh_cli(
        "set-param",
        "lookahead",
        "1.8",
    )
    set_result = decode_json_lines(set_param.stdout)
    assert set_result == [{"ok": True, "op": "set-param", "name": "lookahead", "value": 1.8}]

    param_get = compose_exec(
        "mock-stack",
        "bash",
        "-lc",
        "source /opt/prism/ros2_ws/install/setup.bash && ros2 param get /pure_pursuit_controller lookahead",
    )
    assert "Double value is: 1.8" in param_get.stdout
