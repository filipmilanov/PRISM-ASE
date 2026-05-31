"""Unauthorized ROS 2 node that publishes rogue ControlCommand messages.

Intended for SROS2 access-control verification: this node has NO SROS2
credentials, NO enclave, and deliberately omits SROS2 packages from its
container image.  If SROS2 enforcement is working, these messages will be
silently dropped by the rmw layer and never reach legitimate subscribers.

Rogue identity is marked via header.frame_id = "rogue_talker".
"""

import sys
import time

import rclpy
from rclpy.qos import DurabilityPolicy, HistoryPolicy, QoSProfile, ReliabilityPolicy

from fs_msgs.msg import ControlCommand


ROGUE_FRAME_ID = "rogue_talker"
ROGUE_THROTTLE = 0.999
ROGUE_STEERING = 0.999
ROGUE_BRAKE = 0.0
PUBLISH_HZ = 10.0


def _log(msg: str) -> None:
    """Log to stderr unbuffered so docker compose logs captures it immediately."""
    print(msg, file=sys.stderr, flush=True)


def main() -> None:
    _log("rogue_talker: initializing rclpy")
    rclpy.init()

    node = rclpy.create_node("rogue_talker")

    qos = QoSProfile(
        history=HistoryPolicy.KEEP_LAST,
        depth=1,
        reliability=ReliabilityPolicy.RELIABLE,
        durability=DurabilityPolicy.VOLATILE,
    )

    pub = node.create_publisher(ControlCommand, "/fsds/control_command", qos)
    _log("rogue_talker: publisher created, waiting for Zenoh session (2s)")

    # Allow Zenoh session establishment before publishing.
    time.sleep(2.0)

    _log("rogue_talker: entering publish loop")
    period = 1.0 / PUBLISH_HZ
    seq = 0
    while rclpy.ok():
        msg = ControlCommand()
        msg.header.frame_id = ROGUE_FRAME_ID
        msg.header.stamp = node.get_clock().now().to_msg()
        msg.throttle = ROGUE_THROTTLE
        msg.steering = ROGUE_STEERING
        msg.brake = ROGUE_BRAKE

        pub.publish(msg)
        seq += 1
        if seq % 100 == 1:
            _log(
                f"rogue_talker: published #{seq} "
                f"(throttle={msg.throttle}, steering={msg.steering}, brake={msg.brake})"
            )
        time.sleep(period)


if __name__ == "__main__":
    main()
