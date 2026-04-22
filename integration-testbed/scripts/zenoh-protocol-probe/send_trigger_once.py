import sys

import rclpy
from rclpy.node import Node
from std_srvs.srv import Trigger


class TriggerClient(Node):
    def __init__(self) -> None:
        super().__init__("zenoh_protocol_probe_client")
        self.client = self.create_client(Trigger, "/prism/test_trigger")


def main() -> int:
    rclpy.init()
    node = TriggerClient()
    service_deadline_ns = node.get_clock().now().nanoseconds + 5_000_000_000

    try:
        while (
            rclpy.ok()
            and not node.client.wait_for_service(timeout_sec=0.1)
            and node.get_clock().now().nanoseconds < service_deadline_ns
        ):
            pass
        if not node.client.service_is_ready():
            print("timed out waiting for service", file=sys.stderr)
            return 1

        future = node.client.call_async(Trigger.Request())
        response_deadline_ns = node.get_clock().now().nanoseconds + 5_000_000_000
        while (
            rclpy.ok()
            and not future.done()
            and node.get_clock().now().nanoseconds < response_deadline_ns
        ):
            rclpy.spin_once(node, timeout_sec=0.1)
        if future.done():
            response = future.result()
            print(f"success={response.success} message={response.message}")
            return 0
        print("timed out waiting for response", file=sys.stderr)
        return 1
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    sys.exit(main())
