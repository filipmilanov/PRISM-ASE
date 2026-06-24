#!/usr/bin/env python3

from __future__ import annotations

import argparse
from pathlib import Path

import rerun.blueprint as rrb

APPLICATION_ID = "prism-recording"
DEFAULT_OUTPUT = Path(__file__).with_name("layout.rbl")


def build_blueprint() -> rrb.Blueprint:
    """Build comprehensive Formula engineering telemetry blueprint with all critical metrics."""
    TELEM = "/telemetry"
    return rrb.Blueprint(
        rrb.Tabs(
            # Tab 1: Control Performance Overview (most critical for real-time monitoring)
            rrb.Vertical(
                rrb.Horizontal(
                    rrb.Vertical(
                        rrb.TimeSeriesView(
                            origin=f"{TELEM}/current_speed_mps",
                            name="Speed Tracking",
                        ),
                        rrb.TimeSeriesView(
                            origin=f"{TELEM}/speed_error_mps",
                            name="Speed Error",
                        ),
                        name="Speed Control",
                    ),
                    rrb.Vertical(
                        rrb.TimeSeriesView(
                            origin=f"{TELEM}/cross_track_error_m",
                            name="Cross Track Error",
                        ),
                        rrb.TimeSeriesView(
                            origin=f"{TELEM}/heading_error_rad",
                            name="Heading Error",
                        ),
                        name="Path Tracking",
                    ),
                ),
                rrb.Horizontal(
                    rrb.TimeSeriesView(origin=f"{TELEM}/steering_cmd", name="Steering"),
                    rrb.TimeSeriesView(origin=f"{TELEM}/throttle_cmd", name="Throttle"),
                    rrb.TimeSeriesView(origin=f"{TELEM}/brake_cmd", name="Brake"),
                ),
                name="Control Overview",
            ),

            # Tab 2: Error Metrics (for controller tuning)
            rrb.Horizontal(
                rrb.TimeSeriesView(origin=f"{TELEM}/cross_track_error_m"),
                rrb.TimeSeriesView(origin=f"{TELEM}/heading_error_rad"),
                rrb.TimeSeriesView(origin=f"{TELEM}/speed_error_mps"),
                name="Errors",
            ),

            # Tab 3: Command Signals (actuator commands)
            rrb.Horizontal(
                rrb.TimeSeriesView(origin=f"{TELEM}/steering_cmd"),
                rrb.TimeSeriesView(origin=f"{TELEM}/throttle_cmd"),
                rrb.TimeSeriesView(origin=f"{TELEM}/brake_cmd"),
                name="Commands",
            ),

            # Tab 4: Wheel Dynamics (for traction/slip analysis)
            rrb.Vertical(
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_fl_rpm",
                        name="Front Left RPM",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_fr_rpm",
                        name="Front Right RPM",
                    ),
                ),
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_rl_rpm",
                        name="Rear Left RPM",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_rr_rpm",
                        name="Rear Right RPM",
                    ),
                ),
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_fl_steering_rad",
                        name="FL Steering",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/wheel_fr_steering_rad",
                        name="FR Steering",
                    ),
                ),
                name="Wheel Dynamics",
            ),

            # Tab 5: Vehicle Dynamics (IMU & acceleration data)
            rrb.Vertical(
                rrb.Horizontal(
                    rrb.TimeSeriesView(origin=f"{TELEM}/yaw_rad", name="Yaw Angle"),
                    rrb.TimeSeriesView(origin=f"{TELEM}/yaw_rate_rad_s", name="Yaw Rate"),
                ),
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/lateral_acceleration_mps2",
                        name="Lateral Accel",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/longitudinal_integrator",
                        name="Long. Integrator",
                    ),
                ),
                rrb.TimeSeriesView(
                    origin=f"{TELEM}/longitudinal_saturated",
                    name="Long. Saturated",
                ),
                name="Vehicle Dynamics",
            ),

            # Tab 6: Path & Navigation (trajectory following)
            rrb.Vertical(
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/arc_length_position_m",
                        name="Position on Track",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/lookahead_distance_m",
                        name="Lookahead Distance",
                    ),
                ),
                rrb.Horizontal(
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/path_curvature_per_m",
                        name="Path Curvature",
                    ),
                    rrb.TimeSeriesView(
                        origin=f"{TELEM}/laps",
                        name="Lap Count",
                    ),
                ),
                name="Path & Navigation",
            ),

            # Tab 7: Actuator Response (cmd vs actual)
            rrb.Vertical(
                rrb.TimeSeriesView(origin=f"{TELEM}/steering", name="Steering Actual"),
                rrb.TimeSeriesView(origin=f"{TELEM}/steering_raw_rad", name="Steering Raw"),
                rrb.TimeSeriesView(origin=f"{TELEM}/throttle", name="Throttle Actual"),
                rrb.TimeSeriesView(origin=f"{TELEM}/brake", name="Brake Actual"),
                name="Actuator Response",
            ),

            # Tab 8: System State (timing & mode)
            rrb.Vertical(
                rrb.TimeSeriesView(origin=f"{TELEM}/sim_time_sec", name="Sim Time"),
                rrb.TimeSeriesView(origin=f"{TELEM}/doo_counter", name="DOO Counter"),
                rrb.StateTimelineView(
                    origin=f"{TELEM}/controller_mode",
                    name="Controller Mode",
                ),
                name="System State",
            ),

            active_tab=0,
        ),
        rrb.SelectionPanel(),
        rrb.TimePanel(),
        collapse_panels=False,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate the PRISM telemetry replay Rerun blueprint.")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Path to write the generated .rbl file.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    build_blueprint().save(APPLICATION_ID, args.output)
    print(f"wrote {args.output}")


if __name__ == "__main__":
    main()
