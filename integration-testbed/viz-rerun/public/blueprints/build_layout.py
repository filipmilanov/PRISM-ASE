#!/usr/bin/env python3

from __future__ import annotations

import argparse
from pathlib import Path

import rerun.blueprint as rrb

APPLICATION_ID = "prism-viz-rerun"
DEFAULT_OUTPUT = Path(__file__).with_name("layout.rbl")


def build_blueprint() -> rrb.Blueprint:
    return rrb.Blueprint(
        rrb.Horizontal(
            rrb.Spatial3DView(
                origin="/",
                name="World",
            ),
            rrb.TimeSeriesView(
                origin="/telemetry",
                name="Telemetry",
            ),
        ),
        rrb.TopPanel(),
        rrb.SelectionPanel(),
        rrb.TimePanel(),
        collapse_panels=False,
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate the prism-viz-rerun Rerun blueprint.")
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
