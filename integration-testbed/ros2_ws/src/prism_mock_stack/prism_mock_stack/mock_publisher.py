from __future__ import annotations

import math
from pathlib import Path

import rclpy
from ament_index_python.packages import get_package_share_directory
from geometry_msgs.msg import Pose, PoseStamped, Quaternion, Twist
from nav_msgs.msg import Path as PathMsg
from prism_msgs.msg import CarState, Cone, ConeArray
from rcl_interfaces.msg import FloatingPointRange, ParameterDescriptor, ParameterType, SetParametersResult
from rclpy.node import Node
from rclpy.parameter import Parameter

from prism_mock_stack.track_loader import (
    build_centerline,
    estimate_yaw_rate,
    interpolate_centerline,
    load_track_layout,
)


class MockPublisherNode(Node):
    def __init__(self) -> None:
        super().__init__("pure_pursuit_controller")
        self._last_carstate_time = self.get_clock().now()
        self._arc_length = 0.0

        self._declare_parameters()
        track_path = Path(str(self.get_parameter("track_path").value))
        self._layout = load_track_layout(track_path)
        self._centerline = build_centerline(self._layout, target_spacing=0.5)

        self._cones_msg = self._build_cones_message()
        self._path_points = self._build_path_points()

        self._cones_publisher = self.create_publisher(ConeArray, "/cones", 10)
        self._path_publisher = self.create_publisher(PathMsg, "/paths/global_path", 10)
        self._carstate_publisher = self.create_publisher(CarState, "/carstate", 10)

        self.add_on_set_parameters_callback(self._validate_parameters)

        self._cones_timer = self.create_timer(1.0, self._publish_cones)
        self._path_timer = self.create_timer(1.0, self._publish_path)
        self._carstate_timer = self.create_timer(0.05, self._publish_carstate)

        self._publish_cones()
        self._publish_path()
        self._publish_carstate()

    def _declare_parameters(self) -> None:
        self.declare_parameter("wheelbase", 1.52, _double_descriptor(0.5, 3.0))
        self.declare_parameter("lookahead", 10.0, _double_descriptor(0.5, 20.0))
        self.declare_parameter("kp", 0.05, _double_descriptor(0.0, 10.0))
        self.declare_parameter("kd", 0.001, _double_descriptor(0.0, 10.0))
        self.declare_parameter("ki", 0.01, _double_descriptor(0.0, 10.0))
        self.declare_parameter("velocity_desired", 3.0, _double_descriptor(0.0, 30.0))

        default_track = Path(get_package_share_directory("prism_mock_stack")) / "tracks" / "track.json"
        track_descriptor = ParameterDescriptor(
            type=ParameterType.PARAMETER_STRING,
            description="Installed path to the track layout JSON file.",
            read_only=True,
        )
        self.declare_parameter("track_path", str(default_track), track_descriptor)

    def _validate_parameters(self, params: list[Parameter]) -> SetParametersResult:
        declared = {
            "wheelbase": (0.5, 3.0),
            "lookahead": (0.5, 20.0),
            "kp": (0.0, 10.0),
            "kd": (0.0, 10.0),
            "ki": (0.0, 10.0),
            "velocity_desired": (0.0, 30.0),
        }

        for param in params:
            if param.name == "track_path":
                return SetParametersResult(successful=False, reason="track_path is read_only")
            if param.name not in declared:
                continue
            if param.type_ != Parameter.Type.DOUBLE:
                return SetParametersResult(successful=False, reason=f"{param.name} must be a double")
            lower, upper = declared[param.name]
            value = float(param.value)
            if value < lower or value > upper:
                return SetParametersResult(
                    successful=False,
                    reason=f"{param.name} must be in [{lower}, {upper}]",
                )
        return SetParametersResult(successful=True, reason="")

    def _build_cones_message(self) -> ConeArray:
        msg = ConeArray()
        for cone_position, color in zip(self._layout.all_cones, self._layout.colors, strict=True):
            cone = Cone()
            cone.pose = Pose()
            cone.pose.position.x = float(cone_position[0])
            cone.pose.position.y = float(cone_position[1])
            cone.pose.orientation.w = 1.0
            cone.color = int(color)
            cone.source = Cone.SYNTHETIC
            cone.confidence = 1.0
            msg.cones.append(cone)
        return msg

    def _build_path_points(self) -> list[tuple[float, float, float]]:
        points = []
        for sample, heading in zip(self._centerline.samples, self._centerline.headings, strict=True):
            points.append((float(sample[0]), float(sample[1]), float(heading)))
        return points

    def _publish_cones(self) -> None:
        msg = ConeArray()
        msg.header.stamp = self.get_clock().now().to_msg()
        msg.header.frame_id = "map"
        msg.cones = list(self._cones_msg.cones)
        self._cones_publisher.publish(msg)

    def _publish_path(self) -> None:
        stamp = self.get_clock().now().to_msg()
        msg = PathMsg()
        msg.header.stamp = stamp
        msg.header.frame_id = "map"

        poses = []
        for x_pos, y_pos, heading in self._path_points:
            pose_stamped = PoseStamped()
            pose_stamped.header.stamp = stamp
            pose_stamped.header.frame_id = "map"
            pose_stamped.pose.position.x = x_pos
            pose_stamped.pose.position.y = y_pos
            pose_stamped.pose.orientation = yaw_to_quaternion(heading)
            poses.append(pose_stamped)

        msg.poses = poses
        self._path_publisher.publish(msg)

    def _publish_carstate(self) -> None:
        now = self.get_clock().now()
        dt = (now - self._last_carstate_time).nanoseconds / 1_000_000_000.0
        self._last_carstate_time = now

        velocity_desired = float(self.get_parameter("velocity_desired").value)
        self._arc_length = (self._arc_length + velocity_desired * max(dt, 0.0)) % self._centerline.total_length
        position, heading = interpolate_centerline(self._centerline, self._arc_length)
        yaw_rate = estimate_yaw_rate(self._centerline, self._arc_length, velocity_desired)

        msg = CarState()
        msg.header.stamp = now.to_msg()
        msg.header.frame_id = "map"
        msg.pose.position.x = float(position[0])
        msg.pose.position.y = float(position[1])
        msg.pose.orientation = yaw_to_quaternion(heading)
        msg.velocity = Twist()
        msg.velocity.linear.x = velocity_desired
        msg.velocity.angular.z = yaw_rate
        msg.current_steering_angle = 0.0
        self._carstate_publisher.publish(msg)


def _double_descriptor(lower: float, upper: float) -> ParameterDescriptor:
    return ParameterDescriptor(
        type=ParameterType.PARAMETER_DOUBLE,
        floating_point_range=[
            FloatingPointRange(
                from_value=float(lower),
                to_value=float(upper),
                step=0.0,
            )
        ],
    )


def yaw_to_quaternion(yaw: float) -> Quaternion:
    half = yaw / 2.0
    quaternion = Quaternion()
    quaternion.z = math.sin(half)
    quaternion.w = math.cos(half)
    return quaternion


def main(args: list[str] | None = None) -> None:
    rclpy.init(args=args)
    node = MockPublisherNode()
    try:
        rclpy.spin(node)
    finally:
        node.destroy_node()
        rclpy.shutdown()
