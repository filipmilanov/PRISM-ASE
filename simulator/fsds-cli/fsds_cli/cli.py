#!/usr/bin/env python3
"""
FSDS Command Line Interface

Manage the FSDS simulator stack and control the simulation at runtime.
"""

import os
import sys

import click

from . import docker_utils, control_commands

_VALID_PROFILES = frozenset({"default", "headless", "x11", "bridge", "gamepad", "monitor"})


def _parse_profiles(ctx, param, value):
    """Split comma-separated --profile value into a validated tuple."""
    if not value:
        return ("default",)
    parts = [p.strip() for p in value.split(",") if p.strip()]
    if not parts:
        return ("default",)
    invalid = [p for p in parts if p not in _VALID_PROFILES]
    if invalid:
        raise click.BadParameter(
            f"Invalid profile(s): {', '.join(invalid)}. "
            f"Valid profiles: {', '.join(sorted(_VALID_PROFILES))}"
        )
    return tuple(parts)


@click.group(
    epilog=(
        "Profile details (comma-separated, e.g. --profile x11,gamepad):\n"
        "  default     Headless operation. No display required, uses -nullrhi.\n"
        "              RPC accessible on port 41451.\n"
        "  headless    Same as default but uses headless settings (ViewMode: NoDisplay).\n"
        "              Add --no-gpu for CPU-only operation.\n"
        "  x11         GPU rendering on the host X11/XWayland display.\n"
        "              Requires DISPLAY and Xauthority access.\n"
        "  bridge      Bridge networking with published ports.\n"
        "              Cannot be combined with other profiles.\n"
        "  gamepad     Gamepad control overlay for hand-driving the simulator.\n"
        "  monitor     Web monitor overlay at http://localhost:8088."
    ),
)
@click.option(
    "--compose-dir",
    default=None,
    help="Path to the FSDS compose directory.",
    envvar="FSDS_COMPOSE_DIR",
)
@click.option(
    "--env-file",
    default=None,
    help="Compose environment file.",
)
@click.option(
    "--profile",
    default="default",
    show_default=True,
    callback=_parse_profiles,
    help=(
        "Compose profiles (comma-separated). "
        "default=headless (no display), "
        "headless=headless with headless settings (add --no-gpu for CPU-only), "
        "x11=host X11/XWayland rendering, "
        "bridge=bridge networking (not combinable), "
        "gamepad=gamepad control overlay, "
        "monitor=web monitor overlay."
    ),
)
@click.option(
    "--no-gpu",
    is_flag=True,
    default=False,
    help="Disable GPU support (headless profile only).",
)
@click.pass_context
def cli(ctx, compose_dir, env_file, profile, no_gpu):
    ctx.ensure_object(dict)
    profile_source = ctx.get_parameter_source("profile")
    if compose_dir:
        os.environ["FSDS_COMPOSE_DIR"] = compose_dir
    if no_gpu:
        os.environ["FSDS_HEADLESS_NOGPU"] = "1"
    ctx.obj["env_file"] = env_file
    ctx.obj["profile"] = profile
    ctx.obj["profile_explicit"] = profile_source.name != "DEFAULT"
    ctx.obj["no_gpu"] = no_gpu


@cli.command()
@click.option("--build", "force_build", is_flag=True, help="Force image builds before starting.")
@click.option(
    "--no-build",
    is_flag=True,
    help="Skip the missing-image check and start with existing local images.",
)
@click.pass_context
def up(ctx, force_build, no_build):
    """Start the FSDS stack."""
    if force_build and no_build:
        raise click.UsageError("--build and --no-build cannot be used together.")
    profiles = ctx.obj["profile"]
    click.echo(
        f"Starting FSDS stack (profiles={','.join(profiles)})..."
    )
    docker_utils.compose_up(
        profiles=profiles,
        build=force_build,
        ensure_images=not no_build,
        env_file=ctx.obj.get("env_file"),
        no_gpu=ctx.obj.get("no_gpu", False),
    )
    click.echo("FSDS stack started.")


@cli.command()
@click.pass_context
def down(ctx):
    """Stop and remove the FSDS stack."""
    profiles = ctx.obj["profile"] if ctx.obj["profile_explicit"] else None
    if profiles is None:
        click.echo("Stopping discovered FSDS stacks...")
    else:
        click.echo(f"Stopping FSDS stack (profiles={','.join(profiles)})...")
    docker_utils.compose_down(
        profiles=profiles,
        env_file=ctx.obj.get("env_file"),
        no_gpu=ctx.obj.get("no_gpu", False),
    )
    click.echo("FSDS stack stopped.")


@cli.command(hidden=True)
def build():
    """Deprecated ambiguous build command."""
    raise click.ClickException(
        "Ambiguous command 'build'. Use build-simulator, build-images, or rebuild-all."
    )


@cli.command("build-images")
@click.pass_context
def build_images(ctx):
    """Build FSDS Docker images."""
    profiles = ctx.obj["profile"]
    click.echo(
        f"Building FSDS images (profiles={','.join(profiles)})..."
    )
    docker_utils.compose_build(
        profiles=profiles,
        env_file=ctx.obj.get("env_file"),
        no_gpu=ctx.obj.get("no_gpu", False),
    )
    click.echo("Images built.")


@cli.command("build-simulator")
def build_simulator():
    """Build the packaged Unreal/FSDS simulator artifact."""
    click.echo("Building FSDS simulator artifact...")
    docker_utils.build_simulator()
    click.echo("Simulator artifact built.")


@cli.command("rebuild-all")
@click.pass_context
def rebuild_all(ctx):
    """Build simulator artifact, then Docker images."""
    profiles = ctx.obj["profile"]
    click.echo(
        f"Rebuilding FSDS simulator artifact and images (profiles={','.join(profiles)})..."
    )
    docker_utils.rebuild_all(
        profiles=profiles,
        env_file=ctx.obj.get("env_file"),
        no_gpu=ctx.obj.get("no_gpu", False),
    )
    click.echo("Simulator artifact and images rebuilt.")


@cli.command()
@click.pass_context
def ps(ctx):
    """Show running FSDS containers."""
    profiles = ctx.obj["profile"] if ctx.obj["profile_explicit"] else None
    docker_utils.compose_ps(
        profiles=profiles,
        env_file=ctx.obj.get("env_file"),
        no_gpu=ctx.obj.get("no_gpu", False),
    )


@cli.command()
def pause():
    """Pause the simulation."""
    control_commands.pause()


@cli.command()
def resume():
    """Resume a paused simulation."""
    control_commands.resume()


@cli.command()
def restart():
    """Reset the simulation (vehicle returns to start)."""
    control_commands.reset()


@cli.command()
@click.argument("track_file", type=click.Path(exists=True))
def load_track(track_file):
    """Load a track from a JSON file."""
    control_commands.load_track(track_file)


@cli.command("load-random-track")
@click.option("--length", type=float, default=350.0, show_default=True,
              help="Target lap length in meters (200–500).")
@click.option("--width", type=click.FloatRange(3.0, 7.0), default=5.0,
              show_default=True, help="Target track width in meters (3–7).")
@click.option("--seed", type=int, required=True, help="Random seed.")
def load_random_track(length, width, seed):
    """Generate and load a random track."""
    control_commands.load_random_track(length, seed, width)


@cli.command()
def status():
    """Show simulation status."""
    control_commands.status()


def main():
    try:
        cli(standalone_mode=False)
    except click.ClickException as exc:
        click.echo(exc.format_message(), err=True)
        sys.exit(exc.exit_code)
    except Exception as exc:
        click.echo(f"Error: {exc}", err=True)
        sys.exit(getattr(exc, "returncode", 1))


if __name__ == "__main__":
    main()
