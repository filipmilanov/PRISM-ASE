"""Unit tests for control_commands.py."""

import json
import os
import sys
from unittest import mock

import pytest

from fsds_cli import control_commands


# ---------------------------------------------------------------------------
# _find_container tests
# ---------------------------------------------------------------------------

class TestFindContainer:
    def test_returns_fsds_control_by_compose_label(self):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="abc123\n", stderr="", returncode=0)
            result = control_commands._find_container()
        assert result == "abc123"
        # Verify the Compose service label filter is used (not name filter).
        assert "label=com.docker.compose.service=fsds-control" in " ".join(mock_run.call_args[0][0])

    def test_falls_back_to_bridge_label_when_control_not_running(self):
        responses = [
            mock.Mock(stdout="", stderr="", returncode=0),       # fsds-control label
            mock.Mock(stdout="def456\n", stderr="", returncode=0),  # fsds-bridge label
        ]
        with mock.patch("subprocess.run", side_effect=responses):
            result = control_commands._find_container()
        assert result == "def456"

    def test_falls_back_to_v2_naming_when_labels_miss(self):
        project = os.environ.get("COMPOSE_PROJECT_NAME", "fsds")
        responses = [
            mock.Mock(stdout="", stderr="", returncode=0),  # fsds-control label miss
            mock.Mock(stdout="", stderr="", returncode=0),  # fsds-bridge label miss
            mock.Mock(stdout="true", stderr="", returncode=0),  # fsds-control v2 running
        ]
        with mock.patch("subprocess.run", side_effect=responses):
            result = control_commands._find_container()
        assert result == f"{project}-fsds-control-1"

    def test_exits_when_none_running(self):
        responses = [
            mock.Mock(stdout="", stderr="", returncode=0),   # fsds-control label
            mock.Mock(stdout="", stderr="", returncode=0),   # fsds-bridge label
            mock.Mock(stdout="false", stderr="", returncode=0),  # fsds-control v2
            mock.Mock(stdout="false", stderr="", returncode=0),  # fsds-bridge v2
        ]
        with mock.patch("subprocess.run", side_effect=responses):
            with pytest.raises(SystemExit):
                control_commands._find_container()


# ---------------------------------------------------------------------------
# _ros2_service_call tests
# ---------------------------------------------------------------------------

def test_pause_builds_correct_service_call():
    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="success=True\n", stderr="", returncode=0)
            control_commands.pause()
    cmd_str = mock_run.call_args[0][0]
    assert "ros2 service call" in " ".join(cmd_str)
    assert "/pause_simulation" in " ".join(cmd_str)
    assert "sim_control/srv/PauseSimulation" in " ".join(cmd_str)
    assert '"pause": true' in " ".join(cmd_str)


def test_resume_builds_correct_service_call():
    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="success=True\n", stderr="", returncode=0)
            control_commands.resume()
    cmd_str = mock_run.call_args[0][0]
    assert "/pause_simulation" in " ".join(cmd_str)
    assert "sim_control/srv/PauseSimulation" in " ".join(cmd_str)


def test_reset_builds_correct_service_call():
    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="success=True\n", stderr="", returncode=0)
            control_commands.reset()
    cmd_str = mock_run.call_args[0][0]
    assert "/reset_simulation" in " ".join(cmd_str)
    assert "sim_control/srv/ResetSimulation" in " ".join(cmd_str)


def test_status_calls_topic_echo():
    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="data: ...\n", stderr="", returncode=0)
            control_commands.status()
    cmd_str = mock_run.call_args[0][0]
    assert "ros2 topic echo" in " ".join(cmd_str)
    assert "/status" in " ".join(cmd_str)


# ---------------------------------------------------------------------------
# load_track tests
# ---------------------------------------------------------------------------

VALID_TRACK = {
    "name": "cli-test-track",
    "x": [0.0, 1.0, 2.0],
    "y": [0.0, 1.0, 0.0],
    "color": [1, 2, 1],
    "centerline": [[0.0, 0.0], [1.0, 1.0], [2.0, 0.0], [0.0, 0.0]],
    "start_position": [0.0, 0.0],
    "start_orientation": 0.0,
    "start_finish_line": [[-1.0, 0.0], [1.0, 0.0]],
}


def test_load_track_file_not_found_exits(tmp_path):
    nonexistent = tmp_path / "nonexistent.json"
    with pytest.raises(SystemExit):
        control_commands.load_track(str(nonexistent))


def test_load_track_invalid_json_exits(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("not valid json {")
    with pytest.raises(SystemExit):
        control_commands.load_track(str(bad))


def test_load_track_valid_file_calls_service(tmp_path):
    track_file = tmp_path / "track.json"
    track_file.write_text(json.dumps(VALID_TRACK))

    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="success=True\n", stderr="", returncode=0)
            control_commands.load_track(str(track_file))

    cmd_str = " ".join(mock_run.call_args[0][0])
    assert "/load_track" in cmd_str
    assert "sim_control/srv/LoadTrack" in cmd_str


def test_load_random_track_calls_service():
    with mock.patch.object(control_commands, "_find_container", return_value="fsds-control"):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(stdout="success=True\n", stderr="", returncode=0)
            control_commands.load_random_track(350.0, 0, 6.5)

    cmd_str = " ".join(mock_run.call_args[0][0])
    assert "/load_random_track" in cmd_str
    assert "sim_control/srv/LoadRandomTrack" in cmd_str
    assert '"length": 350.0' in cmd_str
    assert '"width": 6.5' in cmd_str
    assert '"seed": 0' in cmd_str


def test_namespace_defaults_to_prism_namespace():
    import importlib

    try:
        with mock.patch.dict(os.environ, {}, clear=True):
            importlib.reload(control_commands)
            assert control_commands.NAMESPACE == "/fsds/prism"
    finally:
        importlib.reload(control_commands)
