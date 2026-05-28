#!/usr/bin/env python3
"""Bridge from Linux joystick device (/dev/input/js*) to fs_msgs/ControlCommand."""

from __future__ import annotations

import os
import struct
import threading
import time

try:
    import rclpy
    from fs_msgs.msg import ControlCommand
    from rclpy.node import Node
    from rclpy.qos import QoSProfile, ReliabilityPolicy
    from std_msgs.msg import Header
    _HAS_ROS = True
except ImportError:
    _HAS_ROS = False

JS_EVENT_FORMAT = "<IhBB"  # time: u32, value: s16, type: u8, number: u8
JS_EVENT_SIZE = struct.calcsize(JS_EVENT_FORMAT)
JS_EVENT_BUTTON = 0x01
JS_EVENT_AXIS = 0x02
JS_EVENT_INIT = 0x80


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def _normalize_axis(raw: int) -> float:
    return _clamp(raw / 32767.0, -1.0, 1.0)


def _normalize_trigger(raw: int) -> float:
    return _clamp((raw + 32767) / 65534.0, 0.0, 1.0)


def _apply_deadzone(value: float, deadzone: float) -> float:
    return 0.0 if abs(value) < deadzone else value


def joystick_reader(device: str, state: dict, stop: threading.Event) -> None:
    """Reads raw js_events from *device*, updating *state* dict in place."""
    fd = os.open(device, os.O_RDONLY)
    try:
        while not stop.is_set():
            try:
                data = os.read(fd, JS_EVENT_SIZE)
            except BlockingIOError:
                time.sleep(0.001)
                continue
            if len(data) < JS_EVENT_SIZE:
                break
            _time, value, etype, number = struct.unpack(JS_EVENT_FORMAT, data)
            base_type = etype & ~JS_EVENT_INIT
            if base_type == JS_EVENT_AXIS:
                state[number] = value
                state["_last_event_at"] = time.time()
            elif base_type == JS_EVENT_BUTTON:
                btn_state = state.setdefault("_buttons", {})
                btn_state[number] = value != 0
                state["_last_event_at"] = time.time()
        state["_device_ready"] = True
    finally:
        os.close(fd)


class _NodeShim:
    def __init__(self, *args, **kwargs):  # noqa: D107
        pass


_NodeBase = Node if _HAS_ROS else _NodeShim


class GamepadController(_NodeBase):
    def __init__(self) -> None:
        if not _HAS_ROS:
            raise ImportError("rclpy and fs_msgs must be available to use GamepadController")
        super().__init__("gamepad_controller")

        self.declare_parameter("device", "/dev/input/js0")
        self.declare_parameter("throttle_axis", 5)
        self.declare_parameter("steering_axis", 0)
        self.declare_parameter("brake_axis", 2)
        self.declare_parameter("brake_button", 1)
        self.declare_parameter("steering_deadzone", 0.05)
        self.declare_parameter("control_rate_hz", 50.0)
        self.declare_parameter("frame_id", "manual_controller")

        cmd_qos = QoSProfile(depth=1, reliability=ReliabilityPolicy.RELIABLE)
        self._cmd_pub = self.create_publisher(ControlCommand, "/fsds/control_command", cmd_qos)

        rate = self.get_parameter("control_rate_hz").value
        period = 1.0 / max(rate, 1.0)
        self._timer = self.create_timer(period, self._timer_callback)

        self._state: dict = {"_last_event_at": 0.0}
        self._stop_reader = threading.Event()
        device = self.get_parameter("device").value
        self._reader_thread = threading.Thread(
            target=joystick_reader,
            args=(device, self._state, self._stop_reader),
            daemon=True,
        )
        self._reader_thread.start()

        self.get_logger().info(f"Gamepad controller started (device={device})")

    def _timer_callback(self) -> None:
        last_event = self._state.get("_last_event_at", 0.0)
        if last_event == 0.0:
            self._publish_safe_stop("no_device")
            return

        brake_button = self.get_parameter("brake_button").value
        buttons: dict = self._state.get("_buttons", {})
        if buttons.get(brake_button):
            self._publish_safe_stop("brake_button")
            return

        steer_axis = self.get_parameter("steering_axis").value
        throttle_axis = self.get_parameter("throttle_axis").value
        brake_axis = self.get_parameter("brake_axis").value
        deadzone = self.get_parameter("steering_deadzone").value
        frame_id = self.get_parameter("frame_id").value

        steering = _apply_deadzone(
            _normalize_axis(self._state.get(steer_axis, 0)), deadzone
        )
        throttle = _normalize_trigger(self._state.get(throttle_axis, -32767))
        brake = _normalize_trigger(self._state.get(brake_axis, -32767))

        msg = ControlCommand()
        msg.header = Header()
        msg.header.stamp = self.get_clock().now().to_msg()
        msg.header.frame_id = frame_id
        msg.throttle = _clamp(throttle, 0.0, 1.0)
        msg.steering = _clamp(steering, -1.0, 1.0)
        msg.brake = _clamp(brake, 0.0, 1.0)

        self._cmd_pub.publish(msg)

    def _publish_safe_stop(self, reason: str) -> None:
        frame_id = self.get_parameter("frame_id").value
        msg = ControlCommand()
        msg.header = Header()
        msg.header.stamp = self.get_clock().now().to_msg()
        msg.header.frame_id = frame_id
        msg.throttle = 0.0
        msg.steering = 0.0
        msg.brake = 1.0
        self._cmd_pub.publish(msg)

    def destroy_node(self) -> None:
        self._stop_reader.set()
        self._reader_thread.join(timeout=1.0)
        super().destroy_node()


def main() -> None:
    rclpy.init()
    node = GamepadController()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node._publish_safe_stop("shutdown")
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
