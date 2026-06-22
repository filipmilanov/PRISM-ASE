"""Integration tests for FSDS simulation control services.

Requires a running FSDS headless stack:
    docker compose --profile headless -f compose/docker-compose.yml up -d

Run with:
    python3 -m pytest tests/integration/ -v
"""

import json
import os
import subprocess
import sys
import time

import pytest


NAMESPACE = f"/{os.environ.get('FSDS_PRISM_NAMESPACE', 'fsds/prism').lstrip('/')}"
COORD_TOL_M = 1e-5
ODOM_COORD_TOL_M = 5e-5


def _find_container(service: str | None = None) -> str:
    """Find a running FSDS service container.

    Searches by Compose service label first, then falls back to
    the v2 naming convention.
    """
    services = [service] if service else ["fsds-control", "fsds-bridge"]
    for svc in services:
        result = subprocess.run(
            ["docker", "ps", "-q", "--filter",
             f"label=com.docker.compose.service={svc}"],
            capture_output=True, text=True,
        )
        if result.stdout.strip():
            return result.stdout.strip().split("\n")[0]

    project = os.environ.get("COMPOSE_PROJECT_NAME", "fsds")
    for svc in services:
        name = f"{project}-{svc}-1"
        inspect = subprocess.run(
            ["docker", "inspect", "-f", "{{.State.Running}}", name],
            capture_output=True, text=True,
        )
        if inspect.stdout.strip() == "true":
            return name

    raise RuntimeError(
        f"No running FSDS {service or 'control/bridge'} container found. "
        "Start the FSDS headless stack first."
    )


_container = None


def _container_running() -> bool:
    global _container
    if _container is None:
        try:
            _container = _find_container()
        except RuntimeError:
            return False
    result = subprocess.run(
        ["docker", "inspect", "-f", "{{.State.Running}}", _container],
        capture_output=True, text=True,
    )
    return result.stdout.strip() == "true"


try:
    _FSDS_RUNNING = _container_running()
except Exception:
    _FSDS_RUNNING = False

pytestmark = pytest.mark.skipif(
    not _FSDS_RUNNING,
    reason="FSDS control/bridge container is not running - start the FSDS headless stack first",
)


def _exec_in_container(container: str, cmd: str, timeout: int = 15, check: bool = True) -> str:
    """Run a command inside a specific FSDS container."""
    full_cmd = [
        "docker", "exec", container,
        "bash", "-c",
        f"source /opt/ros/${{ROS_DISTRO:-kilted}}/setup.bash && "
        f"source /opt/fsds/ros_ws/install/setup.bash 2>/dev/null; "
        f"{cmd}",
    ]
    result = subprocess.run(full_cmd, capture_output=True, text=True, timeout=timeout)
    if check and result.returncode != 0:
        raise RuntimeError(
            f"Command failed in {container}: {cmd}\nstdout: {result.stdout}\nstderr: {result.stderr}"
        )
    return result.stdout


def _exec(cmd: str, timeout: int = 15, check: bool = True) -> str:
    """Run a command inside the fsds-control container."""
    global _container
    if _container is None:
        _container = _find_container("fsds-control")
    return _exec_in_container(_container, cmd, timeout=timeout, check=check)


def _svc_call(service: str, payload: str = "{}") -> str:
    service_types = {
        "pause_simulation": "sim_control/srv/PauseSimulation",
        "reset_simulation": "sim_control/srv/ResetSimulation",
        "load_track": "sim_control/srv/LoadTrack",
    }
    return _typed_svc_call(service, service_types[service], payload)


def _typed_svc_call(service: str, service_type: str, payload: str = "{}") -> str:
    return _exec(f"ros2 service call {NAMESPACE}/{service} {service_type} '{payload}'",
                 check=False)


def _topic_echo(topic: str) -> str:
    return _exec(f"timeout 5 ros2 topic echo --once {NAMESPACE}/{topic} std_msgs/msg/String")


def _wait_for_status() -> dict:
    for _ in range(10):
        try:
            raw = _topic_echo("status")
            for line in raw.split("\n"):
                if "data:" in line:
                    return json.loads(line.split("data:", 1)[1].strip().strip("'"))
        except Exception:
            time.sleep(1)
    raise RuntimeError(f"Timeout waiting for {NAMESPACE}/status topic")


def test_status_topic_shows_connected():
    """Verify the control node publishes connected=true on the status topic."""
    status = _wait_for_status()
    assert status["connected"] is True, f"Expected connected=true, got {status}"
    assert "paused" in status


def test_pause_resume_roundtrip():
    """Pause then resume the simulation, verifying status changes."""
    output = _svc_call("pause_simulation", '{"pause": true}')
    assert "success=True" in output, f"Pause failed: {output}"

    time.sleep(1)
    status = _wait_for_status()
    assert status["paused"] is True, f"Expected paused=true after pause, got {status}"

    output = _svc_call("pause_simulation", '{"pause": false}')
    assert "success=True" in output, f"Resume failed: {output}"

    time.sleep(1)
    status = _wait_for_status()
    assert status["paused"] is False, f"Expected paused=false after resume, got {status}"


def test_reset_succeeds():
    """Reset the simulation and verify success."""
    output = _svc_call("reset_simulation")
    assert "success=True" in output, f"Reset failed: {output}"


def test_load_track_succeeds():
    """Load a minimal valid track and verify success."""
    track = {
        "name": "integration-smoke",
        "x": [0.0, 1.0, 2.0],
        "y": [0.0, 1.0, 0.0],
        "color": [1, 2, 1],
        "centerline": [[0.0, 0.0], [1.0, 1.0], [2.0, 0.0], [0.0, 0.0]],
        "start_position": [0.0, 0.0],
        "start_orientation": 0.0,
        "start_finish_line": [[-1.0, 0.0], [1.0, 0.0]],
    }
    payload = json.dumps({"track_json": json.dumps(track)})
    output = _svc_call("load_track", payload)
    assert "success=True" in output, f"LoadTrack failed: {output}"


def test_load_track_rejects_invalid_json():
    """Verify LoadTrack rejects invalid JSON."""
    output = _svc_call("load_track", '{"track_json": "not valid json {{{{"}')
    assert "success=False" in output, f"Expected rejection of invalid JSON, got: {output}"


def test_load_track_then_reset_round_trip():
    """Load a track, reset, then verify getRefereeState reflects the cones."""
    track = {
        "name": "integration-roundtrip",
        "x": [10.0, 20.0, 30.0],
        "y": [5.0, 15.0, 25.0],
        "color": [1, 2, 1],
        "centerline": [[7.0, -3.0], [20.0, 15.0], [30.0, 25.0], [7.0, -3.0]],
        "start_position": [7.0, -3.0],
        "start_orientation": 90.0,
        "start_finish_line": [[6.0, -4.0], [8.0, -2.0]],
    }
    payload = json.dumps({"track_json": json.dumps(track)})
    output = _svc_call("load_track", payload)
    assert "success=True" in output, f"LoadTrack failed: {output}"
    assert "and applied" in output, f"Expected 'and applied' in response: {output}"

    # Reset to re-apply the staged track
    output = _svc_call("reset_simulation")
    assert "success=True" in output, f"Reset failed: {output}"

    # Verify RefereeState via getRefereeState RPC inside the container.
    raw = _exec(
        "PYTHONPATH=/opt/fsds/python /opt/fsds/venv/bin/python -c \""
        "from fsds import FSDSClient; c = FSDSClient(port=41451); "
        "s = c.getRefereeState(); "
        "xy = lambda cone, key: cone[key] if isinstance(cone, dict) else getattr(cone, key); "
        "print(len(s.cones)); "
        "print(xy(s.cones[0], 'x') if s.cones else 'none'); "
        "print(xy(s.cones[0], 'y') if s.cones else 'none'); "
        "print(xy(s.cones[-1], 'x') if s.cones else 'none'); "
        "print(xy(s.cones[-1], 'y') if s.cones else 'none'); "
        "print(s.initial_position.x); "
        "print(s.initial_position.y)"
        "\""
    )
    lines = raw.strip().split("\n")
    cone_count = int(lines[0])
    assert cone_count == 5, f"Expected 5 cones in RefereeState, got {cone_count}"

    assert abs(float(lines[1]) - 10.0) <= COORD_TOL_M, f"first cone x: {lines[1]}"
    assert abs(float(lines[2]) - 5.0) <= COORD_TOL_M, f"first cone y: {lines[2]}"
    assert abs(float(lines[3]) - 8.0) <= COORD_TOL_M, f"last cone x: {lines[3]}"
    assert abs(float(lines[4]) - -2.0) <= COORD_TOL_M, f"last cone y: {lines[4]}"


def test_load_random_track_succeeds():
    """Generate and load a random track via the ROS service."""
    output = _typed_svc_call(
        "load_random_track",
        "sim_control/srv/LoadRandomTrack",
        '{"length": 250.0, "width": 5.0, "seed": 1}',
    )
    assert "success=True" in output, f"LoadRandomTrack failed: {output}"
    assert "random_track" in output, output


def test_rep103_track_and_odom_alignment_end_to_end():
    """Generated tracks, ROS track topic, and odom all share REP 103 fsds/map."""
    output = _typed_svc_call(
        "load_random_track",
        "sim_control/srv/LoadRandomTrack",
        '{"length": 350.0, "width": 5.0, "seed": 7}',
    )
    assert "success=True" in output, f"LoadRandomTrack failed: {output}"

    control = _find_container("fsds-control")
    bridge = _find_container("fsds-bridge")
    track_json_text = _exec_in_container(control, "cat /artifacts/tracks/current.json")
    script = rf"""
import json
import time

import rclpy
from fs_msgs.msg import Cone, Track
from nav_msgs.msg import Odometry
from rclpy.qos import DurabilityPolicy, HistoryPolicy, QoSProfile, ReliabilityPolicy

TRACK_TOL = {COORD_TOL_M!r}
ODOM_TOL = {ODOM_COORD_TOL_M!r}
track_json = json.loads({track_json_text!r})

expected = [
    (float(x), float(y), {{1: Cone.BLUE, 2: Cone.YELLOW, 3: Cone.ORANGE_SMALL, 99: Cone.ORANGE_BIG}}[int(color)])
    for x, y, color in zip(track_json['x'], track_json['y'], track_json['color'])
]
expected.extend(
    (float(point[0]), float(point[1]), Cone.ORANGE_BIG)
    for point in track_json.get('start_finish_line', [])
)
start_x, start_y = map(float, track_json['start_position'])

rclpy.init()
node = rclpy.create_node('rep103_alignment_probe')
seen = {{'track': None, 'odom': None}}
track_qos = QoSProfile(
    history=HistoryPolicy.KEEP_LAST,
    depth=1,
    reliability=ReliabilityPolicy.RELIABLE,
    durability=DurabilityPolicy.TRANSIENT_LOCAL,
)
node.create_subscription(Track, '/fsds/testing_only/track', lambda msg: seen.__setitem__('track', msg), track_qos)
odom_qos = QoSProfile(
    history=HistoryPolicy.KEEP_LAST,
    depth=10,
    reliability=ReliabilityPolicy.BEST_EFFORT,
    durability=DurabilityPolicy.VOLATILE,
)
node.create_subscription(Odometry, '/fsds/testing_only/odom', lambda msg: seen.__setitem__('odom', msg), odom_qos)

deadline = time.time() + 15.0
while time.time() < deadline and (seen['track'] is None or seen['odom'] is None):
    rclpy.spin_once(node, timeout_sec=0.1)

track = seen['track']
odom = seen['odom']
if track is None or odom is None:
    raise SystemExit(f"Timed out waiting for topics: track={{track is not None}} odom={{odom is not None}}")

if track.header.frame_id != 'fsds/map':
    raise SystemExit(f"Track frame_id {{track.header.frame_id!r}} != 'fsds/map'")
if odom.header.frame_id != 'fsds/map':
    raise SystemExit(f"Odom frame_id {{odom.header.frame_id!r}} != 'fsds/map'")
if odom.child_frame_id != 'fsds/FSCar':
    raise SystemExit(f"Odom child_frame_id {{odom.child_frame_id!r}} != 'fsds/FSCar'")
if len(track.track) != len(expected):
    raise SystemExit(f"Track length {{len(track.track)}} != expected {{len(expected)}}")

max_error = 0.0
for index, (actual, (x, y, color)) in enumerate(zip(track.track, expected)):
    if actual.color != color:
        raise SystemExit(f"Cone {{index}} color {{actual.color}} != expected {{color}}")
    max_error = max(
        max_error,
        abs(actual.starting_location.x - x),
        abs(actual.starting_location.y - y),
        abs(actual.starting_location.z),
    )

odom_error = max(
    abs(odom.pose.pose.position.x - start_x),
    abs(odom.pose.pose.position.y - start_y),
)
if max_error > TRACK_TOL:
    raise SystemExit(f"Track REP103 coordinate error {{max_error}} > {{TRACK_TOL}}")
if odom_error > ODOM_TOL:
    raise SystemExit(f"Odom REP103 start-position error {{odom_error}} > {{ODOM_TOL}}")

print(f"PASS track_max_error={{max_error:.9g}} odom_max_error={{odom_error:.9g}}")
rclpy.shutdown()
"""
    output = _exec_in_container(
        bridge,
        f"python3 - <<'PY'\n{script}\nPY",
        timeout=30,
    )
    assert "PASS" in output, output
