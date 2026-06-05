"""Unit tests for fsds_control_node.py handler logic with mocked dependencies."""

import json
import sys
from unittest import mock

import pytest


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _restore_sys_modules():
    """Save and restore sys.modules to prevent mock leakage between tests."""
    saved = sys.modules.copy()
    yield
    # NumPy/SciPy/Shapely include extension modules that are not safe to
    # repeatedly unload and reload in one process. Preserve them while still
    # restoring mocked ROS/FSDS modules created by _make_node.
    preserve_roots = {"numpy", "scipy", "shapely", "random_track_generator"}
    preserved = {
        name: module
        for name, module in sys.modules.items()
        if name.split(".", 1)[0] in preserve_roots
    }
    sys.modules.clear()
    sys.modules.update(saved)
    sys.modules.update(preserved)


# ---------------------------------------------------------------------------
# Mock objects
# ---------------------------------------------------------------------------

class MockRpcClient:
    def __init__(self, fail_on=None):
        self.paused = False
        self._reset_called = False
        self._api_enabled = False
        self._fail_on = fail_on or set()
        self._load_track_called_with = None
        self._call_order = []

    def simPause(self, is_paused):
        if "simPause" in self._fail_on:
            raise RuntimeError("simPause failed")
        self.paused = is_paused

    def simIsPaused(self):
        if "simIsPaused" in self._fail_on:
            raise RuntimeError("simIsPaused failed")
        return self.paused

    def reset(self):
        if "reset" in self._fail_on:
            raise RuntimeError("reset failed")
        self._call_order.append("reset")
        self._reset_called = True

    def enableApiControl(self, is_enabled, vehicle_name="FSCar"):
        if "enableApiControl" in self._fail_on:
            raise RuntimeError("enableApiControl failed")
        self._api_enabled = is_enabled

    def loadTrack(self, cones, start_position, start_orientation_rad, start_finish_line, centerline):
        if "loadTrack" in self._fail_on:
            raise RuntimeError("loadTrack failed")
        self._call_order.append("loadTrack")
        self._load_track_called_with = (
            cones,
            start_position,
            start_orientation_rad,
            start_finish_line,
            centerline,
        )

    def ping(self):
        return True


def _make_request(**kwargs):
    req = mock.Mock()
    for k, v in kwargs.items():
        setattr(req, k, v)
    return req


def _make_response():
    resp = mock.Mock()
    resp.success = None
    resp.message = None
    return resp


def _make_node(client, track_output_path="/tmp/fsds-test-track.json"):
    """Build a FsdsControlNode-like object by loading the source with all deps mocked."""
    import importlib.util
    import sys
    from pathlib import Path

    if track_output_path == "/tmp/fsds-test-track.json":
        Path(track_output_path).unlink(missing_ok=True)

    # Provide a stub Node base class
    class StubNode:
        def __init__(self, name):
            pass
        def declare_parameter(self, name, default):
            pass
        def get_parameter(self, name):
            m = mock.Mock()
            if "host" in name:
                m.value = "localhost"
            elif "port" in name:
                m.value = 41451
            elif "track_output_path" in name:
                m.value = track_output_path
            elif "default_track_path" in name:
                m.value = str(Path(track_output_path).with_suffix(".missing-default.json"))
            elif "auto_apply_on_reset" in name:
                m.value = True
            else:
                m.value = 30.0
            return m
        def create_publisher(self, msg_type, topic, qos=10):
            return mock.Mock()
        def create_service(self, srv_type, name, callback, callback_group=None):
            return mock.Mock()
        def create_timer(self, period, callback, callback_group=None):
            return mock.Mock()
        def get_logger(self):
            return mock.Mock()

    # Build mock module hierarchy so "import rclpy" + "from rclpy.node import Node"
    # + "from rclpy.qos import ..." work.
    fake_rclpy_qos = mock.MagicMock()
    fake_rclpy_qos.QoSProfile = mock.Mock()
    fake_rclpy_qos.ReliabilityPolicy = mock.Mock()
    fake_rclpy_qos.DurabilityPolicy = mock.Mock()
    fake_rclpy_node = mock.MagicMock()
    fake_rclpy_node.Node = StubNode
    fake_rclpy_groups = mock.MagicMock()
    fake_rclpy_groups.MutuallyExclusiveCallbackGroup = mock.Mock()
    fake_rclpy_groups.ReentrantCallbackGroup = mock.Mock()
    fake_rclpy_executors = mock.MagicMock()
    fake_rclpy_executors.MultiThreadedExecutor = mock.Mock()
    fake_rclpy = mock.MagicMock()
    fake_rclpy.node = fake_rclpy_node
    fake_rclpy.qos = fake_rclpy_qos
    fake_rclpy.callback_groups = fake_rclpy_groups
    fake_rclpy.executors = fake_rclpy_executors
    fake_rclpy.init = mock.Mock()
    fake_rclpy.spin = mock.Mock()
    fake_rclpy.shutdown = mock.Mock()

    fake_sim_control_srv = mock.MagicMock()
    fake_sim_control_srv.PauseSimulation = mock.Mock()
    fake_sim_control_srv.ResetSimulation = mock.Mock()
    fake_sim_control_srv.LoadTrack = mock.Mock()
    fake_sim_control_srv.LoadRandomTrack = mock.Mock()

    fake_std_msgs_msg = mock.MagicMock()
    fake_std_msgs_msg.String = mock.Mock()
    fake_std_msgs = mock.MagicMock()
    fake_std_msgs.msg = fake_std_msgs_msg

    add = {
        "rclpy": fake_rclpy,
        "rclpy.node": fake_rclpy_node,
        "rclpy.qos": fake_rclpy_qos,
        "rclpy.callback_groups": fake_rclpy_groups,
        "rclpy.executors": fake_rclpy_executors,
        "sim_control": mock.MagicMock(),
        "sim_control.srv": fake_sim_control_srv,
        "std_msgs": fake_std_msgs,
        "std_msgs.msg": fake_std_msgs_msg,
        "fsds": mock.MagicMock(),
    }
    for name, mod_val in add.items():
        sys.modules[name] = mod_val

    src = Path(__file__).resolve().parents[2] / "ros2_ws" / "src" / "sim_control" / "sim_control" / "fsds_control_node.py"
    generator_src = Path(__file__).resolve().parents[3] / "track-generator"
    sys.path.insert(0, str(generator_src))
    spec = importlib.util.spec_from_file_location("fsds_control_node_mod", src)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["fsds_control_node_mod"] = mod
    spec.loader.exec_module(mod)

    node = mod.FsdsControlNode()
    node._client = client
    return node


# ---------------------------------------------------------------------------
# Pause handler tests
# ---------------------------------------------------------------------------

def test_pause_handler_calls_sim_pause_with_true():
    client = MockRpcClient()
    node = _make_node(client)
    req = _make_request(pause=True)
    resp = _make_response()

    node._handle_pause(req, resp)

    assert client.paused is True
    assert resp.success is True
    assert "paused" in resp.message


def test_pause_handler_calls_sim_pause_with_false():
    client = MockRpcClient()
    client.paused = True
    node = _make_node(client)
    req = _make_request(pause=False)
    resp = _make_response()

    node._handle_pause(req, resp)

    assert client.paused is False
    assert resp.success is True
    assert "resumed" in resp.message


def test_pause_handler_returns_failure_on_rpc_error():
    client = MockRpcClient(fail_on={"simPause"})
    node = _make_node(client)
    req = _make_request(pause=True)
    resp = _make_response()

    node._handle_pause(req, resp)

    assert resp.success is False
    assert "simPause failed" in resp.message


# ---------------------------------------------------------------------------
# Reset handler tests
# ---------------------------------------------------------------------------

def test_reset_handler_calls_reset_only():
    """Reset must not call enableApiControl - the bridge owns API control."""
    client = MockRpcClient()
    node = _make_node(client)
    req = _make_request()
    resp = _make_response()

    node._handle_reset(req, resp)

    assert client._reset_called is True
    assert client._api_enabled is False
    assert resp.success is True
    assert resp.message == "reset complete"


def test_reset_handler_returns_failure_on_rpc_error():
    client = MockRpcClient(fail_on={"reset"})
    node = _make_node(client)
    req = _make_request()
    resp = _make_response()

    node._handle_reset(req, resp)

    assert resp.success is False
    assert "reset failed" in resp.message


# ---------------------------------------------------------------------------
# LoadTrack handler tests
# ---------------------------------------------------------------------------

VALID_TRACK = {
    "name": "unit-test-track",
    "x": [0.0, 1.0, 2.0],
    "y": [0.0, 1.0, 0.0],
    "color": [1, 2, 1],
    "centerline": [[0.0, 0.0], [1.0, 1.0], [2.0, 0.0], [0.0, 0.0]],
    "start_position": [0.0, 0.0],
    "start_orientation": 0.0,
    "start_finish_line": [[-1.0, 0.0], [1.0, 0.0]],
}


def test_load_track_valid_json_persists_and_publishes(tmp_path):
    """Valid JSON is persisted to the configured path and published on the topic."""
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(track_json=json.dumps(VALID_TRACK))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is True
    assert "track persisted" in resp.message
    assert "3 cones" in resp.message
    # Persisted authoritatively to disk
    assert out_path.exists()
    assert json.loads(out_path.read_text()) == VALID_TRACK
    # And best-effort published on the topic
    node._track_pub.publish.assert_called_once()
    published = node._track_pub.publish.call_args[0][0]
    assert VALID_TRACK == json.loads(published.data)


def test_load_track_persist_failure_returns_error(tmp_path):
    """If the track cannot be written to disk, the service reports failure."""
    # Point at a path whose parent cannot be created (a regular file)
    blocker = tmp_path / "blocker"
    blocker.write_text("not a dir")
    out_path = blocker / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(track_json=json.dumps(VALID_TRACK))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is False
    assert "Failed to persist track" in resp.message
    # Topic publish is skipped when persistence fails
    node._track_pub.publish.assert_not_called()


def test_load_track_open_centerline_returns_error():
    client = MockRpcClient()
    node = _make_node(client)
    bad = dict(VALID_TRACK, centerline=[[0.0, 0.0], [1.0, 1.0], [2.0, 0.0], [3.0, 0.0]])
    req = _make_request(track_json=json.dumps(bad))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is False
    assert "centerline" in resp.message.lower()


def test_load_track_missing_fields_returns_error():
    client = MockRpcClient()
    node = _make_node(client)
    bad = {"x": [0, 1], "y": [0, 1]}
    req = _make_request(track_json=json.dumps(bad))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is False
    # Schema validation reports missing required property 'color'
    assert "color" in resp.message.lower() or "required" in resp.message.lower()


def test_load_track_invalid_json_returns_error():
    client = MockRpcClient()
    node = _make_node(client)
    req = _make_request(track_json="not valid json {{{")
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is False
    assert "Invalid JSON" in resp.message


# ---------------------------------------------------------------------------
# LoadTrack + RPC integration tests
# ---------------------------------------------------------------------------

def test_handle_load_track_calls_rpc_after_persist(tmp_path):
    """After persisting a valid track, the RPC is invoked with correct args."""
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(track_json=json.dumps(VALID_TRACK))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is True
    assert "and applied" in resp.message
    assert "3 cones" in resp.message
    # RPC was called
    assert client._load_track_called_with is not None
    cones, start_pos, yaw, start_finish_line, centerline = client._load_track_called_with
    assert len(cones) == 3
    assert cones[0] == (0.0, 0.0, 1)
    assert cones[1] == (1.0, 1.0, 0)  # schema color 2 → FSDS Yellow (0)
    assert start_pos == (0.0, 0.0)
    assert yaw == 0.0
    assert start_finish_line == [(-1.0, 0.0), (1.0, 0.0)]
    assert centerline == [(0.0, 0.0), (1.0, 1.0), (2.0, 0.0), (0.0, 0.0)]


def test_handle_load_track_maps_small_orange():
    client = MockRpcClient()
    node = _make_node(client)
    track = dict(VALID_TRACK, color=[1, 2, 3])
    req = _make_request(track_json=json.dumps(track))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert resp.success is True
    cones, _, _, _, _ = client._load_track_called_with
    assert cones[2] == (2.0, 0.0, 3)


def test_handle_load_random_track_generates_applies_and_returns_json(tmp_path):
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(length=250.0, width=5.0, seed=1)
    resp = _make_response()
    resp.track_json = None

    node._handle_load_random_track(req, resp)

    assert resp.success is True
    assert "track persisted" in resp.message
    data = json.loads(resp.track_json)
    assert data["name"] == "random_track"
    assert data["centerline"][0] == data["centerline"][-1]
    assert out_path.exists()
    assert client._load_track_called_with is not None


def test_handle_load_random_track_rejects_invalid_length(tmp_path):
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(length=100.0, width=5.0, seed=0)
    resp = _make_response()
    resp.track_json = None

    node._handle_load_random_track(req, resp)

    assert resp.success is False
    assert resp.track_json == ""
    assert client._load_track_called_with is None
    assert not out_path.exists()


def test_handle_load_random_track_rejects_invalid_width(tmp_path):
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(length=250.0, width=2.0, seed=0)
    resp = _make_response()
    resp.track_json = None

    node._handle_load_random_track(req, resp)

    assert resp.success is False
    assert "width must be between" in resp.message
    assert resp.track_json == ""
    assert client._load_track_called_with is None
    assert not out_path.exists()


def test_handle_load_random_track_defaults_missing_width(tmp_path):
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(length=250.0, seed=0)
    resp = _make_response()
    resp.track_json = None

    node._handle_load_random_track(req, resp)

    assert resp.success is True
    assert out_path.exists()


def test_handle_load_track_does_not_persist_on_rpc_failure(tmp_path):
    """When the RPC fails, no staged file remains for reset to reapply."""
    out_path = tmp_path / "tracks" / "current.json"
    client = MockRpcClient(fail_on={"loadTrack"})
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request(track_json=json.dumps(VALID_TRACK))
    resp = _make_response()

    node._handle_load_track(req, resp)

    assert not out_path.exists()
    assert resp.success is False
    assert "RPC apply failed" in resp.message
    assert "loadTrack failed" in resp.message
    node._track_pub.publish.assert_not_called()


def test_reset_after_failed_load_does_not_reapply_rejected_track(tmp_path):
    out_path = tmp_path / "tracks" / "current.json"
    failing_client = MockRpcClient(fail_on={"loadTrack"})
    node = _make_node(failing_client, track_output_path=str(out_path))
    load_req = _make_request(track_json=json.dumps(VALID_TRACK))
    load_resp = _make_response()

    node._handle_load_track(load_req, load_resp)
    assert load_resp.success is False
    assert not out_path.exists()

    reset_client = MockRpcClient()
    node._client = reset_client
    reset_resp = _make_response()
    node._handle_reset(_make_request(), reset_resp)

    assert reset_resp.success is True
    assert reset_client._reset_called is True
    assert reset_client._load_track_called_with is None


def test_handle_reset_reapplies_staged_track(tmp_path):
    """When a staged track file exists, reset calls loadTrack after reset."""
    out_path = tmp_path / "tracks" / "current.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(VALID_TRACK))

    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request()
    resp = _make_response()

    node._handle_reset(req, resp)

    # loadTrack was called after reset
    assert client._load_track_called_with is not None
    assert len(client._load_track_called_with[0]) == 3
    assert client._reset_called is True
    assert client._call_order == ["reset", "loadTrack"]
    assert resp.success is True


def test_handle_reset_without_staged_track_skips_loadtrack(tmp_path):
    """When no track file exists, reset only calls client.reset()."""
    out_path = tmp_path / "tracks" / "no_such_file.json"
    client = MockRpcClient()
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request()
    resp = _make_response()

    node._handle_reset(req, resp)

    # loadTrack was NOT called
    assert client._load_track_called_with is None
    # reset WAS called
    assert client._reset_called is True
    assert resp.success is True


def test_handle_reset_swallows_loadtrack_failure(tmp_path):
    """When loadTrack raises during reset, reset still proceeds successfully."""
    out_path = tmp_path / "tracks" / "current.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(VALID_TRACK))

    client = MockRpcClient(fail_on={"loadTrack"})
    node = _make_node(client, track_output_path=str(out_path))
    req = _make_request()
    resp = _make_response()

    node._handle_reset(req, resp)

    # loadTrack failed but reset still proceeded
    assert client._reset_called is True
    assert resp.success is True
    assert resp.message == "reset complete"


# ---------------------------------------------------------------------------
# Status publisher tests
# ---------------------------------------------------------------------------

def test_status_publisher_emits_connected_true_when_paused():
    client = MockRpcClient()
    client.paused = True
    node = _make_node(client)

    node._publish_status()

    node._status_pub.publish.assert_called_once()
    msg = node._status_pub.publish.call_args[0][0]
    status = json.loads(msg.data)
    assert status["connected"] is True
    assert status["paused"] is True


def test_status_publisher_emits_connected_false_on_rpc_error():
    client = MockRpcClient(fail_on={"simIsPaused"})
    node = _make_node(client)

    node._publish_status()

    node._status_pub.publish.assert_called_once()
    msg = node._status_pub.publish.call_args[0][0]
    status = json.loads(msg.data)
    assert status["connected"] is False
    assert status["paused"] is None


# ---------------------------------------------------------------------------
# RPC reconnection test
# ---------------------------------------------------------------------------

def test_ensure_rpc_reconnects_on_retry():
    client = MockRpcClient(fail_on={"simPause"})
    node = _make_node(client)

    # First call should fail
    req = _make_request(pause=True)
    resp = _make_response()
    node._handle_pause(req, resp)
    assert resp.success is False

    # Replace client with a working one and re-attempt
    node._client = MockRpcClient()
    resp2 = _make_response()
    node._handle_pause(req, resp2)
    assert resp2.success is True


def test_publish_status_during_client_swap_does_not_raise():
    client = MockRpcClient()
    node = _make_node(client)

    with node._client_lock:
        node._client = None

    node._publish_status()

    node._status_pub.publish.assert_called_once()
    msg = node._status_pub.publish.call_args[0][0]
    status = json.loads(msg.data)
    assert status["connected"] is False
