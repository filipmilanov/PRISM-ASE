"""ROS2 service call helpers via docker exec."""

import json
import os
import shlex
import subprocess
import sys
from pathlib import Path

SERVICE_CONTAINER = "fsds-control"
NAMESPACE = f"/{os.environ.get('FSDS_PRISM_NAMESPACE', 'fsds/prism').lstrip('/')}"


def _find_container() -> str:
    """Find the running fsds-control or fsds-bridge container.

    Searches by Compose service label first (works across Compose versions),
    then falls back to the v2 naming convention ``<project>-<service>-<n>``.
    """
    # 1. Search by Compose service label (most robust).
    for svc in ["fsds-control", "fsds-bridge"]:
        result = subprocess.run(
            [
                "docker", "ps", "-q",
                "--filter", f"label=com.docker.compose.service={svc}",
            ],
            capture_output=True,
            text=True,
        )
        if result.stdout.strip():
            return result.stdout.strip().split("\n")[0]

    # 2. Fallback: v2 naming convention (default project name "fsds").
    project = os.environ.get("COMPOSE_PROJECT_NAME", "fsds")
    for name in [f"{project}-fsds-control-1", f"{project}-fsds-bridge-1"]:
        inspect = subprocess.run(
            ["docker", "inspect", "-f", "{{.State.Running}}", name],
            capture_output=True, text=True,
        )
        if inspect.stdout.strip() == "true":
            return name

    print(
        "Error: No running FSDS control or bridge container found. "
        "Use 'docker compose ps' to verify the stack is up.",
        file=sys.stderr,
    )
    sys.exit(1)


def _ros2_service_call(
    service: str,
    payload: str = "{}",
    timeout: int = 10,
    service_type: str | None = None,
):
    if service_type is None:
        service_type = f"sim_control/srv/{service}"
    container = _find_container()
    quoted_payload = shlex.quote(payload)
    cmd = [
        "docker",
        "exec",
        container,
        "bash",
        "-c",
        f"source /opt/ros/${{ROS_DISTRO:-kilted}}/setup.bash && "
        f"source /opt/fsds/ros_ws/install/setup.bash 2>/dev/null; "
        f"ros2 service call {shlex.quote(f'{NAMESPACE}/{service}')} "
        f"{shlex.quote(service_type)} {quoted_payload}",
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        print(f"Error: Service call timed out after {timeout}s", file=sys.stderr)
        sys.exit(1)
    if result.returncode != 0:
        print(f"Error: {result.stderr.strip()}", file=sys.stderr)
        sys.exit(1)
    return result.stdout


def pause():
    print("Pausing simulation...")
    output = _ros2_service_call(
        "pause_simulation",
        '{"pause": true}',
        service_type="sim_control/srv/PauseSimulation",
    )
    print(output)


def resume():
    print("Resuming simulation...")
    output = _ros2_service_call(
        "pause_simulation",
        '{"pause": false}',
        service_type="sim_control/srv/PauseSimulation",
    )
    print(output)


def reset():
    print("Resetting simulation...")
    output = _ros2_service_call(
        "reset_simulation", service_type="sim_control/srv/ResetSimulation"
    )
    print(output)


def load_track(track_file: str):
    path = Path(track_file)
    if not path.exists():
        print(f"Error: File not found: {track_file}", file=sys.stderr)
        sys.exit(1)

    try:
        data = json.loads(path.read_text())
    except json.JSONDecodeError as e:
        print(f"Error: Invalid JSON in {track_file}: {e}", file=sys.stderr)
        sys.exit(1)

    payload = json.dumps({"track_json": json.dumps(data)})
    num_cones = len(data.get("x", []))
    print(f"Loading track: {track_file} ({num_cones} cones)...")
    output = _ros2_service_call(
        "load_track", payload, service_type="sim_control/srv/LoadTrack"
    )
    print(output)


def load_random_track(length: float, seed: int, width: float = 5.0):
    payload = json.dumps({
        "length": float(length),
        "width": float(width),
        "seed": int(seed),
    })
    print(
        "Generating and loading random track: "
        f"length={length:.0f}m, width={width:.1f}m, seed={seed}..."
    )
    output = _ros2_service_call(
        "load_random_track",
        payload,
        timeout=30,
        service_type="sim_control/srv/LoadRandomTrack",
    )
    print(output)


def status():
    container = _find_container()
    cmd = [
        "docker",
        "exec",
        container,
        "bash",
        "-c",
        f"source /opt/ros/${{ROS_DISTRO:-kilted}}/setup.bash && "
        f"source /opt/fsds/ros_ws/install/setup.bash 2>/dev/null; "
        f"timeout 5 ros2 topic echo --once {shlex.quote(f'{NAMESPACE}/status')} std_msgs/msg/String",
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    except subprocess.TimeoutExpired:
        print("Error: Status check timed out", file=sys.stderr)
        sys.exit(1)
    if result.returncode != 0:
        print(f"Error: {result.stderr.strip()}", file=sys.stderr)
        sys.exit(1)
    print(result.stdout)
