from __future__ import annotations

import threading
import time

import rclpy
from prism_msgs.msg import Cone
from prism_msgs.msg import ConeArray
from rclpy.executors import SingleThreadedExecutor

from prism_mock_stack.mock_publisher import MockPublisherNode


def test_mock_publisher_emits_cones_with_valid_colors() -> None:
    rclpy.init()
    executor = SingleThreadedExecutor()
    publisher_node = MockPublisherNode()
    subscriber_node = rclpy.create_node("mock_stack_test_listener")

    executor.add_node(publisher_node)
    executor.add_node(subscriber_node)

    received_messages: list[ConeArray] = []
    subscription = subscriber_node.create_subscription(
        ConeArray,
        "/cones",
        lambda msg: received_messages.append(msg),
        10,
    )

    spin_thread = threading.Thread(target=executor.spin, daemon=True)
    spin_thread.start()

    deadline = time.monotonic() + 2.0
    try:
        while time.monotonic() < deadline and not received_messages:
            time.sleep(0.05)

        assert received_messages, "expected at least one ConeArray within 2 seconds"
        message = received_messages[0]
        assert message.header.frame_id == "map"
        assert len(message.cones) >= 20
        valid_colors = {
            Cone.UNKNOWN,
            Cone.YELLOW,
            Cone.BLUE,
            Cone.ORANGE_SMALL,
            Cone.ORANGE_BIG,
        }
        assert all(cone.color in valid_colors for cone in message.cones)
    finally:
        del subscription
        executor.shutdown()
        publisher_node.destroy_node()
        subscriber_node.destroy_node()
        rclpy.shutdown()
        spin_thread.join(timeout=1.0)
