import signal
import sys
import threading

import rclpy
from rclpy.node import Node
from std_msgs.msg import String
from std_srvs.srv import Trigger


class ProbeNode(Node):
    def __init__(self) -> None:
        super().__init__("zenoh_protocol_probe")
        self.publisher = self.create_publisher(String, "/prism/test_topic", 10)
        self.create_service(Trigger, "/prism/test_trigger", self.handle_trigger)
        self.timer = self.create_timer(0.5, self.publish_tick)

    def publish_tick(self) -> None:
        msg = String()
        msg.data = "zenoh-protocol-topic-probe"
        self.publisher.publish(msg)
        self.get_logger().info("published /prism/test_topic sample")

    def handle_trigger(
        self, request: Trigger.Request, response: Trigger.Response
    ) -> Trigger.Response:
        del request
        self.get_logger().info("received /prism/test_trigger request")
        response.success = True
        response.message = "zenoh-protocol-service-probe"
        return response


def main() -> int:
    rclpy.init()
    node = ProbeNode()
    stop_event = threading.Event()

    def _shutdown(*_: object) -> None:
        stop_event.set()

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)

    try:
        while rclpy.ok() and not stop_event.is_set():
            rclpy.spin_once(node, timeout_sec=0.1)
    finally:
        node.destroy_node()
        rclpy.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
