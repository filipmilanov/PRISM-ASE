"""Docker Compose helpers for the FSDS CLI."""

import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

_ALL_PROFILES = ("default", "headless", "x11", "bridge", "gamepad", "monitor")
_MAIN_IMAGES = (
    "fsds/zenoh-router:local",
    "fsds/simulator-runtime:local",
    "fsds/ros-bridge:local",
    "fsds/sim-control:local",
)
_BRIDGE_IMAGES = ("fsds/autonomy-test-client:local",)
_GAMEPAD_IMAGES = (
    "fsds/gamepad-controller:local",
    "fsds/zenoh-remote-api:local",
)
_MONITOR_IMAGES = ("fsds/monitor:local",)


@dataclass
class ComposeProject:
    name: str
    working_dir: Path
    config_files: list[str]
    env_file: str | None = None
    containers: list[dict[str, str]] = field(default_factory=list)


def _compose_dir() -> Path:
    env = os.environ.get("FSDS_COMPOSE_DIR")
    if env:
        path = Path(env)
        if not path.is_dir():
            print(
                f"Error: FSDS_COMPOSE_DIR is set to '{env}' but that directory does not exist.",
                file=sys.stderr,
            )
            sys.exit(1)
        return path
    # Default: sibling fsds/compose (fsds-cli/ and fsds/ share the same parent
    # when running from a source checkout). Not valid when pip-installed.
    path = Path(__file__).resolve().parents[2] / "fsds" / "compose"
    if not path.is_dir():
        print(
            "Error: Cannot locate the FSDS compose directory. "
            "Set FSDS_COMPOSE_DIR to the path of the fsds/compose directory.",
            file=sys.stderr,
        )
        sys.exit(1)
    return path


def _fsds_root(compose_dir: Path | None = None) -> Path:
    if compose_dir is None:
        compose_dir = _compose_dir()
    return compose_dir.parent


def _script_path(name: str, compose_dir: Path | None = None) -> Path:
    return _fsds_root(compose_dir) / "scripts" / name


def _has_nvidia_gpu() -> bool:
    """Return True if nvidia-smi is available and reports a usable GPU."""
    if os.environ.get("FSDS_HEADLESS_NOGPU", "").lower() in ("1", "true", "yes"):
        return False
    return shutil.which("nvidia-smi") is not None


def _prepare_x11_env(profiles: tuple[str, ...]) -> None:
    if "x11" not in profiles:
        return
    if not os.environ.get("DISPLAY"):
        print("Error: --profile x11 requires DISPLAY to be set.", file=sys.stderr)
        sys.exit(2)

    xauthority = os.environ.get("FSDS_XAUTHORITY")
    if not xauthority:
        xauthority = os.environ.get("XAUTHORITY")
    if not xauthority:
        home = os.environ.get("HOME")
        if home:
            xauthority = str(Path(home) / ".Xauthority")

    if not xauthority or not Path(xauthority).is_file():
        print(
            "Error: --profile x11 requires an Xauthority file. "
            "Set FSDS_XAUTHORITY or XAUTHORITY to a readable file.",
            file=sys.stderr,
        )
        sys.exit(2)

    os.environ["FSDS_XAUTHORITY"] = xauthority


def _docker_compose_cmd(compose_dir: Path, profiles: tuple[str, ...], *extra_args: str,
                        no_gpu: bool = False) -> list[str]:
    cmd = ["docker", "compose"]
    cmd.extend(["-f", str(compose_dir / "docker-compose.yml")])

    override = compose_dir / "docker-compose.override.yml"
    if override.exists():
        cmd.extend(["-f", str(override)])

    if "bridge" in profiles and len(profiles) > 1:
        print(
            "Error: --profile bridge cannot be combined with other profiles. "
            "Bridge mode redefines core service networking and is incompatible "
            "with display profiles.",
            file=sys.stderr,
        )
        sys.exit(2)

    for p in profiles:
        if p == "headless":
            headless = compose_dir / "docker-compose.headless.yml"
            if headless.exists():
                cmd.extend(["-f", str(headless)])
            if no_gpu or not _has_nvidia_gpu():
                nogpu = compose_dir / "docker-compose.headless-nogpu.yml"
                if nogpu.exists():
                    cmd.extend(["-f", str(nogpu)])
        elif p == "x11":
            x11 = compose_dir / "docker-compose.x11.yml"
            if x11.exists():
                cmd.extend(["-f", str(x11)])
        elif p == "bridge":
            bridge = compose_dir / "docker-compose.bridge.yml"
            if bridge.exists():
                cmd.extend(["-f", str(bridge)])
        elif p == "gamepad":
            gamepad = compose_dir / "docker-compose.gamepad.yml"
            if gamepad.exists():
                cmd.extend(["-f", str(gamepad)])

    for p in profiles:
        cmd.extend(["--profile", p])
    cmd.extend(extra_args)
    return cmd


def _default_env_file(compose_dir: Path, profiles: tuple[str, ...]) -> str | None:
    for p in profiles:
        env_file = compose_dir / "env" / f"{p}.env"
        if env_file.exists():
            return str(env_file)
    return None


def _insert_env_file(args: list[str], env_file: str) -> None:
    """Insert --env-file before the first -f flag so it applies globally."""
    try:
        idx = args.index("-f")
    except ValueError:
        idx = 2
    args.insert(idx, f"--env-file={env_file}")


def _compose_project_args(project: ComposeProject, *extra_args: str) -> list[str]:
    args = ["docker", "compose"]
    if project.env_file:
        args.append(f"--env-file={project.env_file}")
    for config_file in project.config_files:
        args.extend(["-f", config_file])
    args.extend(["-p", project.name])
    args.extend(extra_args)
    return args


def _discover_fsds_projects(compose_dir: Path | None = None, *, all_containers: bool = False) -> list[ComposeProject]:
    """Discover Compose projects for this checkout from Docker labels."""
    if compose_dir is None:
        compose_dir = _compose_dir()
    working_dir = str(compose_dir.resolve())
    ps_cmd = [
        "docker",
        "ps",
        "-a" if all_containers else "",
        "--filter",
        f"label=com.docker.compose.project.working_dir={working_dir}",
        "--format",
        "{{.ID}}",
    ]
    ps_cmd = [arg for arg in ps_cmd if arg]
    result = subprocess.run(ps_cmd, capture_output=True, text=True, check=True)
    ids = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    if not ids:
        return []

    inspect = subprocess.run(
        ["docker", "inspect", *ids],
        capture_output=True,
        text=True,
        check=True,
    )
    projects: dict[str, ComposeProject] = {}
    for container in json.loads(inspect.stdout):
        labels = container.get("Config", {}).get("Labels", {}) or {}
        project_name = labels.get("com.docker.compose.project")
        if not project_name:
            continue
        config_files = [
            part.strip()
            for part in labels.get("com.docker.compose.project.config_files", "").split(",")
            if part.strip()
        ]
        project = projects.setdefault(
            project_name,
            ComposeProject(
                name=project_name,
                working_dir=Path(labels.get("com.docker.compose.project.working_dir", working_dir)),
                config_files=config_files,
                env_file=labels.get("com.docker.compose.project.environment_file") or None,
            ),
        )
        if not project.config_files and config_files:
            project.config_files = config_files
        if project.env_file is None:
            project.env_file = labels.get("com.docker.compose.project.environment_file") or None
        state = container.get("State", {}) or {}
        project.containers.append(
            {
                "project": project_name,
                "service": labels.get("com.docker.compose.service", ""),
                "name": container.get("Name", "").lstrip("/"),
                "state": state.get("Status", ""),
                "status": state.get("Health", {}).get("Status") or state.get("Status", ""),
                "image": container.get("Config", {}).get("Image", ""),
            }
        )
    return sorted(projects.values(), key=lambda project: project.name)


def _print_discovered_ps(projects: list[ComposeProject]) -> None:
    if not projects:
        print("No running FSDS stacks found.")
        return
    rows = [
        ("PROJECT", "SERVICE", "NAME", "STATE", "STATUS", "IMAGE"),
    ]
    for project in projects:
        for container in sorted(project.containers, key=lambda item: item["name"]):
            rows.append(
                (
                    project.name,
                    container["service"],
                    container["name"],
                    container["state"],
                    container["status"],
                    container["image"],
                )
            )
    widths = [max(len(row[i]) for row in rows) for i in range(len(rows[0]))]
    for row in rows:
        print("  ".join(value.ljust(widths[i]) for i, value in enumerate(row)))


def _required_images(profiles: tuple[str, ...]) -> tuple[str, ...]:
    images: list[str] = []
    if any(profile in profiles for profile in ("default", "headless", "x11", "bridge", "monitor")):
        images.extend(_MAIN_IMAGES)
    if "bridge" in profiles:
        images.extend(_BRIDGE_IMAGES)
    if "gamepad" in profiles:
        images.extend(_GAMEPAD_IMAGES)
    if "monitor" in profiles:
        images.extend(_MONITOR_IMAGES)
    return tuple(dict.fromkeys(images))


def _missing_images(profiles: tuple[str, ...]) -> tuple[str, ...]:
    missing = []
    for image in _required_images(profiles):
        result = subprocess.run(
            ["docker", "image", "inspect", image],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if result.returncode != 0:
            missing.append(image)
    return tuple(missing)


def _build_gamepad_images(compose_dir: Path, profiles: tuple[str, ...],
                          env_file: str | None = None) -> None:
    router_profile = next(
        (p for p in ("x11", "headless", "default") if p in profiles), "default"
    )
    gamepad_cmd = ["docker", "compose"]
    gamepad_cmd.extend(["-f", str(compose_dir / "docker-compose.yml")])
    gamepad_cmd.extend(["-f", str(compose_dir / "docker-compose.gamepad.yml")])
    if env_file:
        _insert_env_file(gamepad_cmd, env_file)
    gamepad_cmd.extend(["--profile", router_profile, "--profile", "gamepad"])
    gamepad_cmd.extend(["build", "gamepad-controller", "zenoh-remote-api"])
    subprocess.run(gamepad_cmd, check=True)


def _build_for_profiles(compose_dir: Path, profiles: tuple[str, ...],
                        env_file: str | None = None, no_gpu: bool = False) -> None:
    main_profiles = tuple(p for p in profiles if p != "gamepad")
    if main_profiles:
        compose_build(main_profiles, env_file=env_file, no_gpu=no_gpu)
    if "gamepad" in profiles:
        _build_gamepad_images(compose_dir, profiles, env_file=env_file)


def compose_up(profiles: tuple[str, ...] = ("default",), build: bool = False,
               env_file: str | None = None, no_gpu: bool = False,
               ensure_images: bool = True):
    compose_dir = _compose_dir()
    warn_if_simulator_stale(compose_dir)
    _prepare_x11_env(profiles)
    env_file = env_file or _default_env_file(compose_dir, profiles)

    if build:
        _build_for_profiles(compose_dir, profiles, env_file=env_file, no_gpu=no_gpu)
    elif ensure_images:
        missing = _missing_images(profiles)
        if missing:
            print("Missing FSDS image(s); building: " + ", ".join(missing))
            build_profiles = []
            if any(image in missing for image in (*_MAIN_IMAGES, *_BRIDGE_IMAGES, *_MONITOR_IMAGES)):
                build_profiles.extend(p for p in profiles if p != "gamepad")
            if any(image in missing for image in _GAMEPAD_IMAGES):
                build_profiles.append("gamepad")
            _build_for_profiles(
                compose_dir,
                tuple(dict.fromkeys(build_profiles)),
                env_file=env_file,
                no_gpu=no_gpu,
            )

    args = list(_docker_compose_cmd(compose_dir, profiles, "up", "-d",
                                    no_gpu=no_gpu))
    if env_file:
        _insert_env_file(args, env_file)
    subprocess.run(args, check=True)


def compose_down(profiles: tuple[str, ...] | None = ("default",), env_file: str | None = None,
                 no_gpu: bool = False):
    compose_dir = _compose_dir()
    if profiles is None:
        projects = _discover_fsds_projects(compose_dir, all_containers=True)
        if not projects:
            print("No running FSDS stacks found.")
            return
        for project in projects:
            profile_args = [
                item
                for profile in _ALL_PROFILES
                for item in ("--profile", profile)
            ]
            args = _compose_project_args(project, *profile_args, "down", "-v")
            subprocess.run(args, cwd=str(project.working_dir), check=True)
        return
    args = list(_docker_compose_cmd(compose_dir, profiles, "down", "-v",
                                    no_gpu=no_gpu))
    env_file = env_file or _default_env_file(compose_dir, profiles)
    if env_file:
        _insert_env_file(args, env_file)
    subprocess.run(args, check=True)


def compose_build(profiles: tuple[str, ...] = ("default",), env_file: str | None = None,
                  no_gpu: bool = False):
    compose_dir = _compose_dir()
    script = _script_path("build_images.sh", compose_dir)
    if not script.is_file():
        print(
            "Error: build-images requires an FSDS source checkout with "
            f"{script}.",
            file=sys.stderr,
        )
        sys.exit(1)
    subprocess.run([str(script)], check=True)


def build_simulator():
    compose_dir = _compose_dir()
    script = _script_path("build_simulator.sh", compose_dir)
    if not script.is_file():
        print(
            "Error: build-simulator requires an FSDS source checkout with "
            f"{script}.",
            file=sys.stderr,
        )
        sys.exit(1)
    subprocess.run([str(script)], check=True)


def rebuild_all(profiles: tuple[str, ...] = ("default",), env_file: str | None = None,
                no_gpu: bool = False):
    build_simulator()
    compose_build(profiles=profiles, env_file=env_file, no_gpu=no_gpu)


def warn_if_simulator_stale(compose_dir: Path | None = None) -> None:
    if os.environ.get("FSDS_SKIP_SIMULATOR_STALE_WARNING"):
        return
    script = _script_path("simulator_freshness.py", compose_dir)
    if not script.is_file():
        return
    subprocess.run([str(script), "warn-if-stale"], check=False)


def compose_ps(profiles: tuple[str, ...] | None = ("default",), env_file: str | None = None,
               no_gpu: bool = False):
    compose_dir = _compose_dir()
    if profiles is None:
        _print_discovered_ps(_discover_fsds_projects(compose_dir))
        return
    args = list(_docker_compose_cmd(compose_dir, profiles, "ps",
                                    no_gpu=no_gpu))
    env_file = env_file or _default_env_file(compose_dir, profiles)
    if env_file:
        _insert_env_file(args, env_file)
    subprocess.run(args, check=True)
