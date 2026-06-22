import json
import math
import os
import time

import rclpy
from rclpy.node import Node
from rclpy.qos import DurabilityPolicy, HistoryPolicy, QoSProfile, ReliabilityPolicy

from fs_msgs.msg import ControlCommand, ExtraInfo, Track
from nav_msgs.msg import Odometry


class FullLapProbe(Node):
    """ROS 2 node that validates path following against FSDS telemetry.

    Subscribes to track, odometry, extra_info, and control_command topics,
    then drives a synchronous validation loop verifying:
    - Track integrity (closed centerline, correct frame)
    - Monotonic lap progress
    - Zero cone hits (doo_counter == 0)
    - Standstill + safe-stop after the expected number of laps
    - Minimum average speed

    Call ``run()`` to block until validation completes or fails.
    """

    ROGUE_FRAME_ID = "rogue_talker"
    MIN_AVG_SPEED_MPS = 2.5
    PROGRESS_TOLERANCE = 0.01
    PRE_LAP_STATIONARY_FAIL_SEC = 20.0
    STANDSTILL_SPEED_MPS = 0.02
    STANDSTILL_HOLD_SEC = 1.0
    STANDSTILL_TIMEOUT_SEC = 20.0

    def __init__(self) -> None:
        super().__init__("dv_e2e_probe")
        self._expected_laps = int(os.environ.get("DV_E2E_EXPECTED_LAPS", "1"))
        self._max_total_sec = float("inf")
        self._seen: dict = {"track": None, "odom": [], "extra_info": [], "cmd": []}

        track_qos = QoSProfile(
            history=HistoryPolicy.KEEP_LAST,
            depth=1,
            reliability=ReliabilityPolicy.RELIABLE,
            durability=DurabilityPolicy.TRANSIENT_LOCAL,
        )
        for topic in ("/fsds/prism/testing_only/track", "/fsds/testing_only/track"):
            self.create_subscription(
                Track, topic, lambda m: self._seen.__setitem__("track", m), track_qos
            )
        odom_qos = QoSProfile(
            history=HistoryPolicy.KEEP_LAST,
            depth=10,
            reliability=ReliabilityPolicy.BEST_EFFORT,
            durability=DurabilityPolicy.VOLATILE,
        )
        self.create_subscription(
            Odometry,
            "/fsds/testing_only/odom",
            lambda m: self._seen["odom"].append((time.time(), m)),
            odom_qos,
        )
        for topic in ("/fsds/prism/testing_only/extra_info", "/fsds/testing_only/extra_info"):
            self.create_subscription(
                ExtraInfo, topic, lambda m: self._seen["extra_info"].append((time.time(), m)), 10
            )
        self.create_subscription(
            ControlCommand, "/fsds/control_command", lambda m: self._seen["cmd"].append(m), 10
        )

    @staticmethod
    def _track_length(track: Track) -> float:
        cl = track.centerline
        return sum(
            math.hypot(cl[i].x - cl[i - 1].x, cl[i].y - cl[i - 1].y)
            for i in range(1, len(cl))
        )

    def _check_for_rogue_commands(self) -> None:
        """Detect SROS2 access-control breach: unauthorized ControlCommand messages."""
        rogue = [c for c in self._seen["cmd"] if c.header.frame_id == self.ROGUE_FRAME_ID]
        if rogue:
            sample = rogue[0]
            diag = {
                "rogue_messages_received": len(rogue),
                "rogue_throttle": sample.throttle,
                "rogue_steering": sample.steering,
                "rogue_brake": sample.brake,
                "rogue_frame_id": sample.header.frame_id,
                "total_control_samples": len(self._seen["cmd"]),
            }
            raise RuntimeError(
                f"SROS2 ACCESS CONTROL BREACH: {len(rogue)} unauthorized ControlCommand "
                f"messages received on /fsds/control_command from an unauthenticated publisher. "
                f"SROS2 enforcement is NOT blocking unauthorized participants. "
                f"Diagnostics: {json.dumps(diag)}"
            )

    def run(self) -> dict:
        """Execute the full validation loop. Returns diagnostics dict on success, raises RuntimeError on failure."""
        self._wait_for_initial_data()
        self._check_for_rogue_commands()
        track = self._seen["track"]
        self._validate_track(track)
        permissible_per_lap = self._track_length(track) / (self.MIN_AVG_SPEED_MPS / 2.0)
        self._max_total_sec = permissible_per_lap * self._expected_laps

        lap_crossed_time, drive_start, max_completed_laps = self._monitor_until_lap_complete()
        self._wait_for_standstill(lap_crossed_time)
        return self._compute_diagnostics(drive_start, lap_crossed_time, max_completed_laps)

    # ------------------------------------------------------------------
    # Internal phases
    # ------------------------------------------------------------------

    def _wait_for_initial_data(self) -> None:
        deadline = time.time() + 40.0
        while time.time() < deadline and (
            self._seen["track"] is None
            or not self._seen["odom"]
            or not self._seen["cmd"]
            or not self._seen["extra_info"]
        ):
            rclpy.spin_once(self, timeout_sec=0.1)

        if self._seen["track"] is None:
            raise RuntimeError("FAIL: no track received")
        if not self._seen["odom"]:
            raise RuntimeError("FAIL: no odometry received")
        if not self._seen["cmd"]:
            raise RuntimeError("FAIL: no control command received")
        if not self._seen["extra_info"]:
            raise RuntimeError("FAIL: no extra_info received")

    @staticmethod
    def _validate_track(track: Track) -> None:
        if track.header.frame_id != "fsds/map":
            raise RuntimeError(f"FAIL: bad track frame {track.header.frame_id!r}")
        if len(track.centerline) < 4:
            raise RuntimeError("FAIL: track centerline too short")
        first = track.centerline[0]
        last = track.centerline[-1]
        if math.hypot(first.x - last.x, first.y - last.y) > 1e-6:
            raise RuntimeError("FAIL: track centerline is not closed")

    def _monitor_until_lap_complete(self) -> tuple[float, float, int]:
        """Spin until the expected number of laps are completed."""
        drive_start = time.time()

        initial_extra = self._seen["extra_info"][-1][1]
        initial_completed = math.floor(initial_extra.laps)
        if initial_completed < -1:
            raise RuntimeError(f"FAIL: unexpected initial completed_laps={initial_completed}")

        doo_counter_max = max((ei.doo_counter for _, ei in self._seen["extra_info"]), default=0)
        if doo_counter_max > 0:
            raise RuntimeError(f"FAIL: doo_counter={doo_counter_max}, expected 0")

        max_completed_laps = initial_completed
        last_completed_laps = initial_completed
        last_lap_progress = initial_extra.laps - initial_completed
        high_water_progress = last_lap_progress
        progress_stall_time = drive_start
        lap_crossed_time = None
        last_progress_ts = drive_start
        extra_idx = len(self._seen["extra_info"])

        while True:
            rclpy.spin_once(self, timeout_sec=0.05)
            now = time.time()

            while extra_idx < len(self._seen["extra_info"]):
                _, ei = self._seen["extra_info"][extra_idx]
                extra_idx += 1

                if ei.doo_counter > doo_counter_max:
                    doo_counter_max = ei.doo_counter
                if doo_counter_max > 0:
                    raise RuntimeError(f"FAIL: doo_counter={doo_counter_max}, expected 0")

                completed_laps = math.floor(ei.laps)
                lap_progress = ei.laps - completed_laps
                if not (math.isfinite(lap_progress) and 0.0 <= lap_progress < 1.0):
                    raise RuntimeError(f"FAIL: invalid lap_progress={lap_progress} from laps={ei.laps}")

                if completed_laps == last_completed_laps:
                    if lap_progress < high_water_progress - self.PROGRESS_TOLERANCE:
                        raise RuntimeError(
                            "FAIL: lap_progress regressed "
                            f"from high-water {high_water_progress:.4f} to {lap_progress:.4f} "
                            f"on completed_laps={completed_laps}"
                        )
                    if lap_progress > high_water_progress:
                        high_water_progress = lap_progress
                        progress_stall_time = now
                elif completed_laps == last_completed_laps + 1:
                    last_completed_laps = completed_laps
                    max_completed_laps = max(max_completed_laps, completed_laps)
                    last_lap_progress = lap_progress
                    high_water_progress = lap_progress
                    progress_stall_time = now
                    if completed_laps == self._expected_laps:
                        lap_crossed_time = now
                        break
                elif completed_laps < last_completed_laps:
                    # State reset (sim reset / stale telemetry): restart baseline.
                    last_completed_laps = completed_laps
                    high_water_progress = lap_progress
                    progress_stall_time = now
                else:
                    raise RuntimeError(
                        f"FAIL: completed_laps jumped from {last_completed_laps} to {completed_laps}"
                    )

                last_lap_progress = lap_progress

            if lap_crossed_time is not None:
                break

            stall_dur = now - progress_stall_time
            total_dur = now - drive_start

            if stall_dur > self.PRE_LAP_STATIONARY_FAIL_SEC:
                raise RuntimeError(
                    f"FAIL: stationary for {stall_dur:.0f}s before completing one lap "
                    f"(completed_laps={last_completed_laps}, progress={last_lap_progress:.4f})"
                )

            if total_dur > self._max_total_sec:
                raise RuntimeError(
                    f"FAIL: timeout after {total_dur:.0f}s "
                    f"(completed_laps={last_completed_laps}, progress={last_lap_progress:.4f})"
                )

            if now - last_progress_ts > 15.0:
                last_progress_ts = now
                if self._seen["odom"]:
                    latest = self._seen["odom"][-1][1]
                    speed = math.hypot(latest.twist.twist.linear.x, latest.twist.twist.linear.y)
                else:
                    speed = 0
                self.get_logger().info(
                    f"elapsed={total_dur:.1f}s odom={len(self._seen['odom'])} "
                    f"speed={speed:.2f}m/s completed_laps={last_completed_laps} "
                    f"lap_progress={last_lap_progress:.4f} doo={doo_counter_max}"
                )

        return lap_crossed_time, drive_start, max_completed_laps

    def _wait_for_standstill(self, lap_crossed_time: float) -> None:
        """Wait for vehicle speed to drop below STANDSTILL_SPEED_MPS and hold for STANDSTILL_HOLD_SEC."""
        extra_idx = len(self._seen["extra_info"])
        standstill_since = None
        standstill_deadline = time.time() + self.STANDSTILL_TIMEOUT_SEC

        while time.time() < standstill_deadline:
            rclpy.spin_once(self, timeout_sec=0.05)
            while extra_idx < len(self._seen["extra_info"]):
                _, ei = self._seen["extra_info"][extra_idx]
                extra_idx += 1
                if ei.doo_counter > 0:
                    raise RuntimeError(f"FAIL: doo_counter={ei.doo_counter}, expected 0 after lap")

            if not self._seen["odom"]:
                continue
            latest = self._seen["odom"][-1][1]
            speed = math.hypot(latest.twist.twist.linear.x, latest.twist.twist.linear.y)
            if speed <= self.STANDSTILL_SPEED_MPS:
                if standstill_since is None:
                    standstill_since = time.time()
                elif time.time() - standstill_since >= self.STANDSTILL_HOLD_SEC:
                    return
            else:
                standstill_since = None

        # Timeout — build diagnostics
        speed = 0.0
        if self._seen["odom"]:
            latest = self._seen["odom"][-1][1]
            speed = math.hypot(latest.twist.twist.linear.x, latest.twist.twist.linear.y)
        recent_speeds = []
        if self._seen["odom"]:
            recent = self._seen["odom"][-200:]
            recent_speeds = [math.hypot(m.twist.twist.linear.x, m.twist.twist.linear.y) for _, m in recent]
        last_cmds = []
        if self._seen["cmd"]:
            last_cmds = [{"t": c.throttle, "s": c.steering, "b": c.brake} for c in self._seen["cmd"][-10:]]
        diag = {
            "standstill_timeout_speed": speed,
            "recent_speeds_head": recent_speeds[-10:] if recent_speeds else [],
            "recent_speeds_tail": recent_speeds[:10] if recent_speeds else [],
            "last_control_commands": last_cmds,
            "control_samples_total": len(self._seen["cmd"]),
            "lap_crossed_time_s": lap_crossed_time - (time.time() - self.STANDSTILL_TIMEOUT_SEC) if lap_crossed_time else None,
        }
        raise RuntimeError(f"FAIL: vehicle did not reach standstill after lap -- {json.dumps(diag)}")

    def _compute_diagnostics(self, drive_start: float, lap_crossed_time: float, max_completed_laps: int) -> dict:
        """Build and validate the full diagnostics dict. Returns it on success, raises on failure."""
        finite_odom = [
            (ts, m) for ts, m in self._seen["odom"]
            if math.isfinite(m.pose.pose.position.x)
            and math.isfinite(m.pose.pose.position.y)
            and math.isfinite(m.twist.twist.linear.x)
            and math.isfinite(m.twist.twist.linear.y)
        ]

        final_pose = (
            {"x": finite_odom[-1][1].pose.pose.position.x, "y": finite_odom[-1][1].pose.pose.position.y}
            if finite_odom else None
        )

        doo_counter_max = max((ei.doo_counter for _, ei in self._seen["extra_info"]), default=0)

        diag = {
            "doo_counter_max": doo_counter_max,
            "extra_completed_laps": max((math.floor(ei.laps) for _, ei in self._seen["extra_info"]), default=-1),
            "extra_lap_progress": (
                self._seen["extra_info"][-1][1].laps - math.floor(self._seen["extra_info"][-1][1].laps)
                if self._seen["extra_info"] else None
            ),
            "max_completed_laps": max_completed_laps,
            "finite_odom_samples": len(finite_odom),
            "control_samples": len(self._seen["cmd"]),
            "final_pose": final_pose,
            "drive_duration_s": time.time() - drive_start,
            "lap_crossed_time_s": lap_crossed_time - drive_start if lap_crossed_time else None,
        }

        if doo_counter_max > 0:
            raise RuntimeError(f"FAIL: doo_counter={doo_counter_max}, expected 0 -- {json.dumps(diag)}")

        for _ts, msg in finite_odom:
            if msg.header.frame_id != "fsds/map":
                raise RuntimeError("FAIL: bad odom frame")
            if msg.child_frame_id != "fsds/FSCar":
                raise RuntimeError("FAIL: bad odom child frame")

        accel_end_idx = None
        for i, (_ts, msg) in enumerate(finite_odom):
            speed = math.hypot(msg.twist.twist.linear.x, msg.twist.twist.linear.y)
            if speed >= self.MIN_AVG_SPEED_MPS:
                accel_end_idx = i
                break

        if accel_end_idx is None:
            raise RuntimeError(f"FAIL: never reached {self.MIN_AVG_SPEED_MPS} m/s -- {json.dumps(diag)}")

        lap_crossed_cutoff = lap_crossed_time or time.time()
        speeds = [
            math.hypot(m.twist.twist.linear.x, m.twist.twist.linear.y)
            for ts, m in finite_odom[accel_end_idx:]
            if ts <= lap_crossed_cutoff
        ]
        avg_speed = sum(speeds) / len(speeds) if speeds else 0.0
        max_speed = max(speeds) if speeds else 0.0

        diag["avg_steady_speed_mps"] = avg_speed
        diag["max_speed_mps"] = max_speed

        if avg_speed < self.MIN_AVG_SPEED_MPS:
            raise RuntimeError(f"FAIL: avg speed {avg_speed:.3f} < {self.MIN_AVG_SPEED_MPS} m/s -- {json.dumps(diag)}")

        if not self._seen["cmd"]:
            raise RuntimeError("FAIL: no control commands received")

        recent = self._seen["cmd"][-20:]
        safe_count = sum(1 for c in recent
                         if abs(c.throttle) < 1e-6 and abs(c.steering) < 1e-6 and abs(c.brake - 1.0) < 1e-6)
        last_cmd = self._seen["cmd"][-1]
        is_safe = (abs(last_cmd.throttle) < 1e-6 and abs(last_cmd.steering) < 1e-6 and abs(last_cmd.brake - 1.0) < 1e-6)

        diag["post_lap_safe_count"] = safe_count
        diag["last_cmd_safe_stop"] = is_safe
        diag["last_cmd"] = {"throttle": last_cmd.throttle, "steering": last_cmd.steering, "brake": last_cmd.brake}

        if not is_safe:
            raise RuntimeError(
                f"FAIL: last control command is not safe-stop: "
                f"throttle={last_cmd.throttle}, steering={last_cmd.steering}, brake={last_cmd.brake} "
                f"-- {json.dumps(diag)}"
            )

        return diag
