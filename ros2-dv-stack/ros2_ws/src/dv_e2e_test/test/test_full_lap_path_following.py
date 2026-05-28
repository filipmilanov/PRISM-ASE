"""launch_testing E2E test: validates single-lap path following against FSDS."""

import json
import os

import launch
import launch_testing
import launch_testing.actions
import launch_testing.markers
from launch_ros.actions import Node


@launch_testing.markers.keep_alive
def generate_test_description():
    return launch.LaunchDescription([
        Node(
            package="dv_e2e_test",
            executable="full_lap_probe",
            name="dv_e2e_probe",
            output="screen",
        ),
        launch_testing.actions.ReadyToTest(),
    ])


class TestFullLapPathFollowing:
    OUTPUT_FILE = "/tmp/e2e_diag.json"

    def test_probe_completes(self, proc_info, proc_output):
        expected_laps = int(os.environ.get("DV_E2E_EXPECTED_LAPS", "1"))
        proc_info.assertWaitForShutdown("dv_e2e_probe", timeout=expected_laps * 200 + 60)

        # Also verify we see the diagnostic JSON in stdout
        proc_output.assertWaitFor("avg_steady_speed_mps", timeout=10)

        # Parse diagnostics from the output file written by the probe node
        output_file = os.environ.get("DV_E2E_OUTPUT", self.OUTPUT_FILE)
        if not os.path.exists(output_file):
            raise AssertionError(f"Probe output file not found: {output_file}")

        with open(output_file) as f:
            metrics = json.load(f)

        assert metrics["doo_counter_max"] == 0, f"cones hit: {metrics}"
        assert metrics["extra_completed_laps"] >= expected_laps, \
            f"laps not completed: expected {expected_laps}, got {metrics['extra_completed_laps']}"
        assert metrics["avg_steady_speed_mps"] >= 2.5, f"avg speed too low: {metrics}"
        assert metrics["last_cmd_safe_stop"] is True, f"last command not safe-stop: {metrics}"
