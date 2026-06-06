"""Launch description for the full-lap E2E test probe."""

from launch import LaunchDescription
from launch.actions import DeclareLaunchArgument
from launch.substitutions import LaunchConfiguration
from launch_ros.actions import Node
import launch_testing.actions


def generate_launch_description():
    output_file = LaunchConfiguration("output_file", default="/tmp/e2e_diag.json")

    return LaunchDescription([
        DeclareLaunchArgument("output_file", default_value="/tmp/e2e_diag.json"),
        Node(
            package="dv_e2e_test",
            executable="full_lap_probe",
            name="dv_e2e_probe",
            output="screen",
            additional_env={"DV_E2E_OUTPUT": output_file},
        ),
        launch_testing.actions.ReadyToTest(),
    ])
