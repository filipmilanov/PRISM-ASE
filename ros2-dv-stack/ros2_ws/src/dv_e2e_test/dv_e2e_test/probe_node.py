"""Standalone entry point for the full-lap probe, invocable as a ros2 run target."""

import json
import os
import sys

import rclpy

from dv_e2e_test.probe_common import FullLapProbe


def main() -> None:
    rclpy.init()
    probe = FullLapProbe()
    try:
        result = probe.run()
        # Print JSON for capture by launch_testing / stdout parsing
        output = json.dumps(result)
        print(output, flush=True)
        # Also write to file for robust retrieval in launch_testing IoHandler
        output_path = os.environ.get("DV_E2E_OUTPUT", "/tmp/e2e_diag.json")
        with open(output_path, "w") as f:
            f.write(output + "\n")
    except RuntimeError as exc:
        print(str(exc), flush=True)
        sys.exit(1)
    finally:
        rclpy.shutdown()


if __name__ == "__main__":
    main()
