#!/usr/bin/env python3
"""
FSDS Simulation Control Node

Connects to the FSDS simulator via msgpack-rpc and exposes ROS2 services
for pause/resume, reset, and track loading.
"""

import json
import os
import tempfile
import threading
import time
from pathlib import Path

import rclpy
from rclpy.callback_groups import MutuallyExclusiveCallbackGroup, ReentrantCallbackGroup
from rclpy.executors import MultiThreadedExecutor
from rclpy.node import Node
from rclpy.qos import DurabilityPolicy, QoSProfile, ReliabilityPolicy
from std_msgs.msg import String

from sim_control.srv import LoadRandomTrack, LoadTrack, PauseSimulation, ResetSimulation, ValidateTrack


try:
    from random_track_generator import generate_track_from_length
except ImportError:
    generate_track_from_length = None

try:
    import jsonschema
    _HAS_JSONSCHEMA = True
except ImportError:
    _HAS_JSONSCHEMA = False

def _load_track_schema():
    """Load the track JSON Schema from the filesystem.

    Tries the container path first (where the Dockerfile copies schemas/),
    then falls back to a path relative to this source file for dev/testing.
    """
    candidates = [
        Path("/opt/fsds/schemas/track.schema.json"),
        Path(__file__).resolve().parents[5] / "schemas" / "track.schema.json",
    ]
    for p in candidates:
        if p.is_file():
            return json.loads(p.read_text())
    raise FileNotFoundError(
        f"track.schema.json not found at any of: {[str(p) for p in candidates]}"
    )


TRACK_SCHEMA = _load_track_schema()


class FsdsControlNode(Node):
    def __init__(self):
        super().__init__("fsds_control_node")

        self.declare_parameter("rpc_host", "localhost")
        self.declare_parameter("rpc_port", 41451)
        self.declare_parameter("rpc_timeout", 30.0)
        self.declare_parameter(
            "track_output_path", "/artifacts/tracks/current.json"
        )
        self.declare_parameter(
            "default_track_path", "/opt/fsds/tracks/default_track.json"
        )
        self.declare_parameter("auto_apply_on_reset", True)

        self._rpc_host = self.get_parameter("rpc_host").value
        self._rpc_port = self.get_parameter("rpc_port").value
        self._rpc_timeout = self.get_parameter("rpc_timeout").value
        self._track_output_path = self.get_parameter("track_output_path").value
        self._default_track_path = self.get_parameter("default_track_path").value
        self._auto_apply_on_reset = self.get_parameter("auto_apply_on_reset").value

        self._client = None
        self._client_lock = threading.RLock()
        self._last_rpc_attempt = 0.0
        self._rpc_failures = 0
        self._connect_rpc()

        # Status uses TRANSIENT_LOCAL so late subscribers (healthcheck, CLI
        # `status`, smoke tests) receive the last cached sample immediately.
        status_qos = QoSProfile(
            depth=1,
            reliability=ReliabilityPolicy.RELIABLE,
            durability=DurabilityPolicy.TRANSIENT_LOCAL,
        )
        # loaded_track is also TRANSIENT_LOCAL so any future bridge can pick
        # up the most recently loaded track on subscribe.
        track_qos = QoSProfile(
            depth=1,
            reliability=ReliabilityPolicy.RELIABLE,
            durability=DurabilityPolicy.TRANSIENT_LOCAL,
        )
        self._status_pub = self.create_publisher(String, "status", status_qos)
        self._track_pub = self.create_publisher(String, "loaded_track", track_qos)

        # Service handlers and the status timer must not block each other.
        # Slow handlers (reset) get a reentrant group so they can be preempted
        # by the timer; the timer gets its own mutually-exclusive group so a
        # publish doesn't reenter itself.
        srv_group = ReentrantCallbackGroup()
        timer_group = MutuallyExclusiveCallbackGroup()

        self._pause_srv = self.create_service(
            PauseSimulation,
            "pause_simulation",
            self._handle_pause,
            callback_group=srv_group,
        )
        self._reset_srv = self.create_service(
            ResetSimulation,
            "reset_simulation",
            self._handle_reset,
            callback_group=srv_group,
        )
        self._load_track_srv = self.create_service(
            LoadTrack,
            "load_track",
            self._handle_load_track,
            callback_group=srv_group,
        )
        self._load_random_track_srv = self.create_service(
            LoadRandomTrack,
            "load_random_track",
            self._handle_load_random_track,
            callback_group=srv_group,
        )

        self._validate_track_srv = self.create_service(
            ValidateTrack,
            "validate_track",
            self._handle_validate_track,
            callback_group=srv_group,
        )

        self._status_timer = self.create_timer(
            1.0, self._publish_status, callback_group=timer_group
        )
        self.get_logger().info(
            f"FSDS control node ready (rpc={self._rpc_host}:{self._rpc_port})"
        )
        self._publish_default_loaded_track()
        self._stage_default_track()

    def _connect_rpc(self):
        now = time.monotonic()
        # Short backoff initially so callers right after startup get a retry
        # before the simulator finishes its slow path; lengthen after repeated
        # failures to avoid log spam.
        if self._rpc_failures == 0:
            backoff = 0.0
        elif self._rpc_failures <= 3:
            backoff = 1.0
        elif self._rpc_failures <= 10:
            backoff = 5.0
        elif self._rpc_failures <= 30:
            backoff = 30.0
        else:
            backoff = 120.0
        if now - self._last_rpc_attempt < backoff:
            return
        self._last_rpc_attempt = now
        try:
            from fsds import FSDSClient
        except ImportError as exc:
            self._rpc_failures += 1
            if self._rpc_failures == 1:
                self.get_logger().error(
                    f"FSDS Python package not importable: {exc}"
                )
            else:
                self.get_logger().warning(
                    f"FSDS Python package still not importable "
                    f"(attempt {self._rpc_failures}): {exc}"
                )
            return
        try:
            # Release the previous client before creating a new one.
            with self._client_lock:
                old = self._client
                self._client = None
            if old is not None:
                for meth in ("close", "disconnect"):
                    if hasattr(old, meth):
                        try:
                            getattr(old, meth)()
                        except Exception:
                            pass

            client = FSDSClient(
                ip=self._rpc_host,
                port=self._rpc_port,
                timeout_value=self._rpc_timeout,
            )
            client.ping()
            with self._client_lock:
                self._client = client
            self._rpc_failures = 0
            self.get_logger().info(
                f"RPC connected ({self._rpc_host}:{self._rpc_port})"
            )
        except Exception as exc:
            self._rpc_failures += 1
            with self._client_lock:
                self._client = None
            self.get_logger().warning(f"RPC connection failed: {exc}")

    def _ensure_rpc(self):
        with self._client_lock:
            client = self._client
        if client is None:
            self._connect_rpc()
            with self._client_lock:
                client = self._client
        if client is None:
            raise RuntimeError("No RPC connection to FSDS simulator")
        return client

    def _handle_pause(self, request, response):
        try:
            client = self._ensure_rpc()
            with self._client_lock:
                client.simPause(request.pause)
            response.success = True
            response.message = "paused" if request.pause else "resumed"
        except Exception as exc:
            response.success = False
            response.message = str(exc)
        return response

    def _handle_reset(self, request, response):
        # Reset does not call enableApiControl. The bridge owns the API
        # control session; preempting it here can detach the bridge depending
        # on its reconnect behavior.
        try:
            client = self._ensure_rpc()

            with self._client_lock:
                client.reset()

            # Re-apply the staged track (if any) after reset so cones and
            # vehicle start pose match the last load_track request.  Reset
            # returns the pawn to its original PlayerStart; loadTrack then
            # teleports it to the staged start pose.
            if self._auto_apply_on_reset:
                track_path = Path(self._track_output_path)
                if track_path.exists():
                    try:
                        data = json.loads(track_path.read_text())
                        with self._client_lock:
                            self._apply_track_via_rpc(client, data)
                    except Exception as exc:
                        self.get_logger().warning(
                            f"Failed to re-apply staged track after reset: {exc}"
                        )

            response.success = True
            response.message = "reset complete"
        except Exception as exc:
            response.success = False
            response.message = str(exc)
        return response

    def _publish_default_loaded_track(self):
        """Publish the simulator-loaded startup track for late ROS bridge subscribers."""
        default_path = Path(self._default_track_path)
        if not default_path.exists():
            return
        try:
            track_json = default_path.read_text()
            data = json.loads(track_json)
            semantic_error = self._validate_track_semantics(data)
            if semantic_error:
                self.get_logger().warning(
                    f"Default track not published on loaded_track: {semantic_error}"
                )
                return
            msg = String()
            msg.data = track_json
            self._track_pub.publish(msg)
        except Exception as exc:
            self.get_logger().warning(
                f"Default track not published on loaded_track: {exc}"
            )

    def _stage_default_track(self):
        """Apply and persist the default track so _handle_reset can re-stage it."""
        default_path = Path(self._default_track_path)
        if not default_path.exists():
            self.get_logger().info("No default track to stage")
            return
        try:
            data = json.loads(default_path.read_text())
            semantic_error = self._validate_track_semantics(data)
            if semantic_error:
                self.get_logger().warning(
                    f"Default track not staged for reset: {semantic_error}"
                )
                return
        except Exception as exc:
            self.get_logger().warning(
                f"Default track not staged for reset (load failed): {exc}"
            )
            return

        try:
            client = self._ensure_rpc()
            with self._client_lock:
                self._apply_track_via_rpc(client, data)
        except Exception as exc:
            self.get_logger().warning(
                f"Default track not staged for reset (RPC failed): {exc}"
            )
            return

        try:
            self._persist_track(default_path.read_text())
            self.get_logger().info("Default track staged for reset")
        except Exception as exc:
            self.get_logger().warning(
                f"Default track not staged for reset (persist failed): {exc}"
            )

    def _persist_track2(self, track_json: str) -> str:
        """Write the validated track JSON to a shared volume.

        Returns the absolute path that was written. Atomic via temp-file rename.
        """
        out_path = Path(self._track_output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(
            prefix=out_path.name + ".",
            suffix=".tmp",
            dir=str(out_path.parent),
        )
        try:
            with os.fdopen(fd, "w") as f:
                f.write(track_json)
            os.replace(tmp_name, out_path)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise
        return str(out_path)

    def _persist_track(self, track_json: str, extra_json: str = "") -> str:
        """Write the track JSON (plus optional extra metadata) to a shared volume."""
        out_path = Path(self._track_output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)

        if extra_json:
            try:
                combined = json.loads(track_json)
                combined["extra"] = json.loads(extra_json)
                content = json.dumps(combined, indent=2)
            except (json.JSONDecodeError, TypeError) as exc:
                self.get_logger().warning(f"Ignoring malformed extra_json: {exc}")
                content = track_json
        else:
            content = track_json

        fd, tmp_name = tempfile.mkstemp(
            prefix=out_path.name + ".",
            suffix=".tmp",
            dir=str(out_path.parent),
        )
        try:
            with os.fdopen(fd, "w") as f:
                f.write(content)
            os.replace(tmp_name, out_path)
        except Exception:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise
        return str(out_path)

    def _validate_track_json(self, track_json: str) -> tuple[bool, str, dict | None]:
        """Returns (ok, message, parsed_data). parsed_data is None if invalid."""
        try:
            data = json.loads(track_json)
        except json.JSONDecodeError as exc:
            return False, f"Invalid JSON: {exc}", None

        if _HAS_JSONSCHEMA:
            try:
                jsonschema.validate(instance=data, schema=TRACK_SCHEMA)
            except jsonschema.ValidationError as exc:
                return False, str(exc), None

        semantic_error = self._validate_track_semantics(data)
        if semantic_error:
            return False, semantic_error, None

        return True, f"valid track ({len(data.get('x', []))} cones)", data

    @staticmethod
    def _validate_track_semantics(data):
        required = {
            "name",
            "x",
            "y",
            "color",
            "centerline",
            "start_position",
            "start_orientation",
            "start_finish_line",
        }
        missing = required - set(data.keys())
        if missing:
            return f"Missing required fields: {sorted(missing)}"

        x_len = len(data.get("x", []))
        y_len = len(data.get("y", []))
        c_len = len(data.get("color", []))
        sp_len = len(data.get("start_position", []))
        sf_len = len(data.get("start_finish_line", []))
        centerline = data.get("centerline", [])
        if x_len < 1:
            return "Track must have at least one cone"
        if not (x_len == y_len == c_len):
            return (
                f"x, y, and color arrays must have equal length "
                f"(got {x_len}, {y_len}, {c_len})"
            )
        if not isinstance(centerline, list) or len(centerline) < 4:
            return "centerline must have at least 4 points"
        bad_centerline_points = [
            i for i, point in enumerate(centerline)
            if not isinstance(point, list) or len(point) != 2
        ]
        if bad_centerline_points:
            return (
                f"centerline points must be [x, y] pairs "
                f"(bad indices: {bad_centerline_points})"
            )
        if centerline[0] != centerline[-1]:
            return "centerline must be closed (first and last point must match)"
        if sp_len != 2:
            return f"start_position must have exactly 2 elements (got {sp_len})"
        if sf_len < 2:
            return f"start_finish_line must have at least 2 points (got {sf_len})"
        bad_points = [
            i for i, point in enumerate(data.get("start_finish_line", []))
            if not isinstance(point, list) or len(point) != 2
        ]
        if bad_points:
            return (
                f"start_finish_line points must be [x, y] pairs "
                f"(bad indices: {bad_points})"
            )
        return None

    @staticmethod
    def _apply_track_via_rpc(client, data):
        """Build cone list from validated dict and call the loadTrack RPC.

        The schema stores start_orientation in degrees; the RPC expects radians.
        Schema colors are mapped to FSDS ConeColor values:
        1=Blue, 2=Yellow, 3=OrangeSmall. start_finish_line points are
        rendered separately as OrangeLarge cones.
        """
        import math

        _FSDS_COLOR = {1: 1, 2: 0, 3: 3}
        cones = [
            (float(data["x"][i]), float(data["y"][i]),
             _FSDS_COLOR[int(data["color"][i])])
            for i in range(len(data["x"]))
        ]
        start_finish_line = [
            (float(point[0]), float(point[1]))
            for point in data["start_finish_line"]
        ]
        centerline = [
            (float(point[0]), float(point[1]))
            for point in data["centerline"]
        ]
        start_pos = (float(data["start_position"][0]), float(data["start_position"][1]))
        yaw_rad = math.radians(float(data["start_orientation"]))

        client.loadTrack(cones, start_pos, yaw_rad, start_finish_line, centerline)

    def _apply_validated_track2(self, data: dict, track_json: str) -> tuple[bool, str]:
        try:
            client = self._ensure_rpc()
            with self._client_lock:
                self._apply_track_via_rpc(client, data)
        except Exception as exc:
            return False, f"RPC apply failed: {exc}"

        try:
            written_path = self._persist_track(track_json)
        except OSError as exc:
            return False, f"Failed to persist track: {exc}"

        msg = String()
        msg.data = track_json
        self._track_pub.publish(msg)
        return True, f"track persisted to {written_path} and applied ({len(data.get('x', []))} cones)"

    def _apply_validated_track(self, data: dict, track_json: str, extra_json: str = "") -> tuple[bool, str]:
        try:
            client = self._ensure_rpc()
            with self._client_lock:
                self._apply_track_via_rpc(client, data)
        except Exception as exc:
            return False, f"RPC apply failed: {exc}"

        try:
            written_path = self._persist_track(track_json, extra_json)
        except OSError as exc:
            return False, f"Failed to persist track: {exc}"

        msg = String()
        msg.data = track_json  # keep schema-only payload on the topic for the ROS bridge
        self._track_pub.publish(msg)
        return True, f"track persisted to {written_path} and applied ({len(data.get('x', []))} cones)"

    def _handle_validate_track(self, request, response):
        response.success, response.message, _ = self._validate_track_json(request.track_json)
        return response

    def _handle_load_track2(self, request, response):
        ok, message, data = self._validate_track_json(request.track_json)
        if not ok:
            response.success = False
            response.message = message
            return response
        try:
            response.success, response.message = self._apply_validated_track(
                data, request.track_json
            )
        except Exception as exc:
            response.success = False
            response.message = str(exc)
        return response

    def _handle_load_track(self, request, response):
        ok, message, data = self._validate_track_json(request.track_json)
        if not ok:
            response.success = False
            response.message = message
            return response
        try:
            extra_json = getattr(request, "extra_json", "") or ""
            response.success, response.message = self._apply_validated_track(
                data, request.track_json, extra_json
            )
        except Exception as exc:
            response.success = False
            response.message = str(exc)
        return response

    def _handle_load_random_track(self, request, response):
        if generate_track_from_length is None:
            response.success = False
            response.message = "random_track_generator package is not importable"
            response.track_json = ""
            return response
        try:
            try:
                width = float(getattr(request, "width", 0.0) or 5.0)
            except (TypeError, ValueError):
                width = 5.0
            data = generate_track_from_length(
                float(request.length),
                int(request.seed),
                width=width,
            )
            track_json = json.dumps(data)
            if _HAS_JSONSCHEMA:
                jsonschema.validate(instance=data, schema=TRACK_SCHEMA)
            semantic_error = self._validate_track_semantics(data)
            if semantic_error:
                response.success = False
                response.message = semantic_error
                response.track_json = ""
                return response
            response.success, response.message = self._apply_validated_track(data, track_json)
            response.track_json = track_json if response.success else ""
        except Exception as exc:
            response.success = False
            response.message = str(exc)
            response.track_json = ""
        return response

    def _publish_status(self):
        msg = String()
        try:
            client = self._ensure_rpc()
            with self._client_lock:
                paused = client.simIsPaused()
            msg.data = json.dumps({"connected": True, "paused": paused})
        except Exception:
            msg.data = json.dumps({"connected": False, "paused": None})
        self._status_pub.publish(msg)


def main():
    rclpy.init()
    node = None
    executor = MultiThreadedExecutor()
    try:
        node = FsdsControlNode()
        executor.add_node(node)
        executor.spin()
    except KeyboardInterrupt:
        pass
    finally:
        executor.shutdown()
        if node is not None:
            node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
