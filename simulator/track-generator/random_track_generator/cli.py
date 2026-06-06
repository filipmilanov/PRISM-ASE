"""Track generator CLI - generate, validate, and render FSDS tracks."""

import argparse
import json
import sys
from pathlib import Path

from .track_generator import (
    DEFAULT_TRACK_WIDTH,
    MAX_TRACK_WIDTH,
    MIN_TRACK_WIDTH,
    generate_track_from_length,
)
from .track import load_json, validate, SimType


def _cmd_generate(args):
    """Generate a random track and write to JSON."""
    data = generate_track_from_length(
        args.length,
        args.seed,
        width=args.width,
        name=args.name or f"random_track_{args.seed}",
    )
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")
    print(json.dumps({"name": data["name"], "output": args.output}))
    return 0


def _cmd_validate(args):
    """Validate an existing track JSON file."""
    results = validate(args.track_file)
    all_passed = True
    for check_name, result in results.items():
        status = "PASS" if result["passed"] else "FAIL"
        if not result["passed"]:
            all_passed = False
        print(f"  [{status}] {check_name}: {result['detail']}")
    return 0 if all_passed else 1


def _cmd_render(args):
    """Render a track JSON file to SVG."""
    track = load_json(args.track_file)
    out_dir = Path(args.output) if args.output else Path(args.track_file).parent
    track.save(out_dir, SimType.SVG)
    svg_path = out_dir / f"{track.name}.svg"
    print(f"SVG written to {svg_path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate, validate, and render FSDS cone-layout tracks."
    )
    sub = parser.add_subparsers(dest="command")

    # --- generate
    gen = sub.add_parser("generate", help="Generate a random track")
    gen.add_argument("--length", type=float, default=350.0,
                     help="Target lap length in meters (200-500, default: 350)")
    gen.add_argument("--width", type=float, default=DEFAULT_TRACK_WIDTH,
                     help=(
                         "Target track width in meters "
                         f"({MIN_TRACK_WIDTH:.0f}-{MAX_TRACK_WIDTH:.0f}, "
                         f"default: {DEFAULT_TRACK_WIDTH:.1f})"
                     ))
    gen.add_argument("--seed", type=int, required=True, help="Random seed")
    gen.add_argument("--name", default=None, help="Track name (default: random_track_<seed>)")
    gen.add_argument("--output", required=True, help="Output JSON file path")
    gen.set_defaults(func=_cmd_generate)

    # --- validate
    val = sub.add_parser("validate", help="Validate an existing track JSON")
    val.add_argument("track_file", help="Path to track JSON file")
    val.set_defaults(func=_cmd_validate)

    # --- render
    rend = sub.add_parser("render", help="Render a track JSON to SVG")
    rend.add_argument("track_file", help="Path to track JSON file")
    rend.add_argument("--output", default=None,
                      help="Output directory (default: same as input file)")
    rend.set_defaults(func=_cmd_render)

    args = parser.parse_args(argv)
    if not hasattr(args, "func"):
        parser.print_help()
        return 1

    try:
        return args.func(args)
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
