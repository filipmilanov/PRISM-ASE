#!/usr/bin/env python3

from __future__ import annotations

import argparse
from pathlib import Path

import rerun.blueprint as rrb

APPLICATION_ID = "prism-recording"
DEFAULT_OUTPUT = Path(__file__).with_name("layout.rbl")


def build_blueprint() -> rrb.Blueprint:
    """Build telemetry-only blueprint with error metrics, command signals, and controller mode tabs."""
    TELEM = "/telemetry"
    return rrb.Blueprint(
        rrb.Tabs(
            rrb.Horizontal(
                rrb.TimeSeriesView(origin=f"{TELEM}/cross_track_error_m"),
                rrb.TimeSeriesView(origin=f"{TELEM}/heading_error_rad"),
                rrb.TimeSeriesView(origin=f"{TELEM}/speed_error_mps"),
                name="Errors",
            ),
            rrb.Horizontal(
                rrb.TimeSeriesView(origin=f"{TELEM}/steering_cmd"),
                rrb.TimeSeriesView(origin=f"{TELEM}/throttle_cmd"),
                rrb.TimeSeriesView(origin=f"{TELEM}/brake_cmd"),
                name="Cmd",
            ),
            rrb.StateTimelineView(
                origin=f"{TELEM}/controller_mode",
                name="Mode",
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
