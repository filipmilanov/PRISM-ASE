from __future__ import annotations

from tests.helpers import compose_exec, protocol_service


def test_param_roundtrip_rclpy() -> None:
    response = compose_exec(
        "adapter-node",
        "ros2",
        "service",
        "call",
        protocol_service("set_parameters"),
        "prism_msgs/srv/SetParameters",
        "{auth_token: '', parameters: [{name: 'lookahead', value: {type: 3, double_value: 1.8}}]}",
    )
    assert "successful=True" in response.stdout

    param_get = compose_exec(
        "mock-stack",
        "bash",
        "-lc",
        "source /opt/prism/ros2_ws/install/setup.bash && ros2 param get /pure_pursuit_controller lookahead",
    )
    assert "Double value is: 1.8" in param_get.stdout
