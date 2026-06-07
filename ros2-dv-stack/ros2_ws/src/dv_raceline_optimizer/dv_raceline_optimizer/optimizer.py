"""Raceline optimization — TUMFTM global_racetrajectory_optimization backend."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import hashlib
import json
import math
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import numpy as np

try:
    import jsonschema
except ImportError:  # pragma: no cover – exercised in status path
    jsonschema = None

try:
    import yaml
except ImportError:  # pragma: no cover – exercised in status path
    yaml = None

# CasADi is required *only* for the "mintime" objective.
try:
    import casadi  # noqa: F401

    TUM_MINTIME_AVAILABLE = True
except ImportError:  # pragma: no cover – mintime not installed
    TUM_MINTIME_AVAILABLE = False

# ---------------------------------------------------------------------------
#  Public constants
# ---------------------------------------------------------------------------

SUPPORTED_OBJECTIVES = ("shortest_path", "mincurv")
if TUM_MINTIME_AVAILABLE:
    SUPPORTED_OBJECTIVES = SUPPORTED_OBJECTIVES + ("mintime",)

DEFAULT_OBJECTIVE = "mincurv"


# ---------------------------------------------------------------------------
#  Dataclasses
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Point:
    x: float
    y: float


@dataclass(frozen=True)
class VehicleConfig:
    """Immutable snapshot of ``fsds_vehicle.yaml``."""

    raw: dict[str, Any]
    hash: str
    wheel_base_m: float
    vehicle_width_m: float
    max_steer_rad: float
    v_max_mps: float
    ax_max_mps2: float
    brake_max_mps2: float
    ay_max_mps2: float
    sample_ds_m: float
    safety_margin_m: float
    min_width_m: float
    min_speed_mps: float
    # Lateral-grip derate for the planned velocity profile (speed-gated).
    lateral_grip_factor: float
    lateral_derate_speed_mps: float
    lateral_derate_full_speed_mps: float
    mincurv_inside_gain: float
    mintime_inside_gain: float
    width_smoothing_window: int
    min_segment_length_m: float
    max_speed_error_mps: float
    max_curvature_error_radpm: float
    # segment tuning — vehicle-aware thresholds (from segments.tuning)
    curvature_fraction: float
    brake_accel_fraction: float
    exit_accel_fraction: float
    steer_straight: float
    steer_corner: float
    steer_brake: float
    steer_exit: float


class RacelineOptimizationError(RuntimeError):
    """Raised when optimization cannot produce a valid result."""


# ---------------------------------------------------------------------------
#  Public helpers (used by the ROS 2 node)
# ---------------------------------------------------------------------------


def load_vehicle_config(path: str | Path) -> VehicleConfig:
    if yaml is None:
        raise RacelineOptimizationError("python3-yaml is not installed")
    path = Path(path)
    data = yaml.safe_load(path.read_text()) or {}
    canonical = json.dumps(data, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]
    vehicle = data.get("vehicle", {})
    optimizer = data.get("optimizer", {})
    segments = data.get("segments", {})
    tuning = segments.get("tuning", {}) if isinstance(segments, dict) else {}

    # Lateral-grip derate — sanitise so the optimizer never hard-fails on bad
    # config: an invalid factor or threshold pair falls back to "no derate".
    grip_factor = float(optimizer.get("lateral_grip_factor", 0.80))
    if not (0.0 < grip_factor <= 1.0):
        grip_factor = 1.0
    derate_v0 = float(optimizer.get("lateral_derate_speed_mps", 8.0))
    derate_v1 = float(optimizer.get("lateral_derate_full_speed_mps", 16.0))
    if not (0.0 <= derate_v0 < derate_v1):
        # Invalid window → disable the ramp (factor still applied is moot at 1.0).
        derate_v0, derate_v1, grip_factor = 0.0, 1.0, 1.0

    return VehicleConfig(
        raw=data,
        hash=digest,
        wheel_base_m=float(vehicle.get("wheel_base_m", 1.55)),
        vehicle_width_m=float(vehicle.get("vehicle_width_m", 1.35)),
        max_steer_rad=float(vehicle.get("max_steer_rad", 0.698)),
        v_max_mps=float(vehicle.get("v_max_mps", 15.0)),
        ax_max_mps2=float(vehicle.get("ax_max_mps2", 4.0)),
        brake_max_mps2=float(vehicle.get("brake_max_mps2", 8.0)),
        ay_max_mps2=float(vehicle.get("ay_max_mps2", 7.5)),
        sample_ds_m=float(optimizer.get("sample_ds_m", 0.75)),
        safety_margin_m=float(optimizer.get("safety_margin_m", 0.35)),
        min_width_m=float(optimizer.get("min_width_m", 1.5)),
        min_speed_mps=float(optimizer.get("min_speed_mps", 1.0)),
        lateral_grip_factor=grip_factor,
        lateral_derate_speed_mps=derate_v0,
        lateral_derate_full_speed_mps=derate_v1,
        mincurv_inside_gain=float(
            optimizer.get("mincurv_inside_gain", 1.15)
        ),
        mintime_inside_gain=float(
            optimizer.get("mintime_inside_gain", 1.55)
        ),
        width_smoothing_window=int(
            optimizer.get("width_smoothing_window", 5)
        ),
        min_segment_length_m=float(
            segments.get("min_segment_length_m", _SEG_MIN_LENGTH_DEFAULT_M)
        ),
        max_speed_error_mps=float(
            segments.get("max_speed_error_mps", _SEG_VX_TOLERANCE_DEFAULT_MPS)
        ),
        max_curvature_error_radpm=float(
            tuning.get("max_curvature_error_radpm", _SEG_CURV_TOLERANCE_DEFAULT_RADPM)
        ),
        curvature_fraction=float(tuning.get("curvature_fraction", 0.267)),
        brake_accel_fraction=float(tuning.get("brake_accel_fraction", 0.10)),
        exit_accel_fraction=float(tuning.get("exit_accel_fraction", 0.15)),
        steer_straight=float(tuning.get("steer_straight", 0.85)),
        steer_corner=float(tuning.get("steer_corner", 0.95)),
        steer_brake=float(tuning.get("steer_brake", 0.92)),
        steer_exit=float(tuning.get("steer_exit", 0.90)),
    )


def load_json_schema(path: str | Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text())


# ---------------------------------------------------------------------------
#  Main entry point
# ---------------------------------------------------------------------------


def optimize_track_json(
    track_json: str,
    objective: str,
    vehicle_config: VehicleConfig,
    track_schema: dict[str, Any],
    raceline_schema: dict[str, Any] | None = None,
) -> tuple[str, str]:
    """Run the TUM global racetrajectory optimization pipeline.

    Returns:
        ``(raceline_json, segment_overrides_json)`` — both are serialised
        JSON strings.
    """
    started = time.perf_counter()

    # ---- 1.  Validate inputs --------------------------------------------------
    if objective not in SUPPORTED_OBJECTIVES:
        raise RacelineOptimizationError(
            f"objective must be one of {', '.join(SUPPORTED_OBJECTIVES)}"
        )
    track = _parse_and_validate_track(track_json, track_schema)
    _check_centerline(track)

    # ---- 2.  Convert track to TUM format (ndarray) ----------------------------
    from .tum_solver.track_converter import track_dict_to_tum_format

    reftrack_imp = track_dict_to_tum_format(track, vehicle_config)

    # ---- 3.  Synthesize ggv / ax_max_machines in a temp directory -------------
    from .tum_solver.ggv_synthesizer import synthesize_ggv_csvs

    with TemporaryDirectory() as tmpdir:
        ggv_path, ax_max_path = synthesize_ggv_csvs(
            vehicle_config, Path(tmpdir)
        )

        # ---- 4.  Run the TUM pipeline -----------------------------------------
        from .tum_solver.pipeline import run_tum_pipeline

        tum_opts = (
            vehicle_config.raw.get("optimizer", {})
            .get("tum", {})
        )
        trajectory = run_tum_pipeline(
            reftrack_imp=reftrack_imp,
            objective=objective,
            ggv_path=ggv_path,
            ax_max_machines_path=ax_max_path,
            vehicle_config=vehicle_config,
            tum_opts=tum_opts if tum_opts else None,
        )

    # ---- 5.  Convert TUM output → raceline JSON -------------------------------
    samples = _tum_trajectory_to_samples(trajectory)
    closed_path = [[float(s["x_m"]), float(s["y_m"])] for s in samples]
    closed_path = _ensure_closed(closed_path)

    # ---- 6.  Segment overrides (reuse existing logic) -------------------------
    segment_overrides, segment_meta = _segment_overrides(
        samples, objective, vehicle_config
    )

    # ---- 7.  Build & validate raceline document -------------------------------
    raceline_doc = {
        "version": "1.0",
        "frame_id": "fsds/map",
        "track_name": str(track["name"]),
        "objective": objective,
        "closed_path": closed_path,
        "samples": samples,
        "metadata": {
            "source": "TUMFTM global_racetrajectory_optimization",
            "vehicle_config_hash": vehicle_config.hash,
            "track_fingerprint": _track_fingerprint(track),
            "segment_partition": segment_meta,
            "velocity_derate": {
                "lateral_grip_factor": vehicle_config.lateral_grip_factor,
                "derate_speed_mps": vehicle_config.lateral_derate_speed_mps,
                "derate_full_speed_mps": vehicle_config.lateral_derate_full_speed_mps,
            },
            "runtime_ms": round(
                (time.perf_counter() - started) * 1000.0, 3
            ),
        },
    }
    _validate_raceline_doc(raceline_doc, raceline_schema)
    return (
        json.dumps(raceline_doc, separators=(",", ":")),
        json.dumps(segment_overrides, separators=(",", ":")),
    )


# ---------------------------------------------------------------------------
#  Track parsing / validation
# ---------------------------------------------------------------------------


def _parse_and_validate_track(
    track_json: str, schema: dict[str, Any]
) -> dict[str, Any]:
    try:
        track = json.loads(track_json)
    except json.JSONDecodeError as exc:
        raise RacelineOptimizationError(
            f"track_json is malformed: {exc}"
        ) from exc
    if jsonschema is not None:
        try:
            jsonschema.validate(track, schema)
        except jsonschema.ValidationError as exc:
            raise RacelineOptimizationError(
                f"track_json schema validation failed: {exc.message}"
            ) from exc
    for key in ("x", "y", "color"):
        if len(track.get(key, [])) != len(track.get("x", [])):
            raise RacelineOptimizationError(
                "track x, y, and color arrays must have equal length"
            )
    return track


def _check_centerline(track: dict[str, Any]) -> None:
    centerline = _closed_points(track["centerline"], "centerline")
    if _polyline_length(centerline) <= 1e-6:
        raise RacelineOptimizationError("centerline length must be positive")


def _closed_points(
    raw: list[list[float]], name: str
) -> list[Point]:
    points = [Point(float(p[0]), float(p[1])) for p in raw]
    if len(points) < 4:
        raise RacelineOptimizationError(
            f"{name} must contain at least 4 points"
        )
    if _dist(points[0], points[-1]) > 1e-6:
        raise RacelineOptimizationError(f"{name} must be closed")
    return points


def _polyline_length(points: list[Point]) -> float:
    return sum(
        _dist(points[i - 1], points[i]) for i in range(1, len(points))
    )


def _dist(a: Point, b: Point) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def _track_fingerprint(track: dict[str, Any]) -> str:
    canonical = json.dumps(
        track, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------------------
#  TUM trajectory → raceline samples
# ---------------------------------------------------------------------------


def _tum_trajectory_to_samples(
    trajectory: np.ndarray,
) -> list[dict[str, float]]:
    """Convert a ``(M, 7)`` TUM trajectory ndarray to our sample dicts.

    Columns: ``[s_m, x_m, y_m, psi_rad, kappa_radpm, vx_mps, ax_mps2]``.
    """
    return [
        {
            "s_m": float(row[0]),
            "x_m": float(row[1]),
            "y_m": float(row[2]),
            "psi_rad": float(row[3]),
            "kappa_radpm": float(row[4]),
            "vx_mps": float(row[5]),
            "ax_mps2": float(row[6]),
        }
        for row in trajectory
    ]


def _ensure_closed(path: list[list[float]]) -> list[list[float]]:
    if len(path) < 2:
        return path
    first = path[0]
    last = path[-1]
    if (
        math.hypot(first[0] - last[0], first[1] - last[1]) > 1e-6
    ):
        return path + [first]
    return path


# ---------------------------------------------------------------------------
#  Segment overrides
# ---------------------------------------------------------------------------

# Tolerances for greedy segmentation — track-length-independent error budgets.
# Keeping speed / curvature constant within these bounds produces segments that
# are "close enough" to the optimised 7-column trajectory.
_SEG_VX_TOLERANCE_DEFAULT_MPS = 2.0  # m/s per segment
_SEG_CURV_TOLERANCE_DEFAULT_RADPM = 0.03  # rad/m per segment
_SEG_MIN_LENGTH_DEFAULT_M = 8.0  # m  (implicitly caps segment count)

# Lookahead / control parameter tuning — dimensionless fractions
_KAPPA_NORM_FRACTION = 0.267  # fraction of vehicle curvlim for lookahead saturation
_BRAKE_ACCEL_FRACTION = 0.10  # fraction of brake_max for brake classification
_EXIT_ACCEL_FRACTION = 0.15  # fraction of ax_max for exit classification
_EXTREME_KAPPA_FRACTION = 0.30  # fraction of curvlim for "extreme" curvature threshold
_CURV_FLOOR_FRACTION = 0.04  # fraction of curvlim used as curvature_high floor

# Steering authority per segment kind (fraction of max_steer_rad)
_STEER_STRAIGHT = 0.85
_STEER_CORNER = 0.95
_STEER_BRAKE = 0.92
_STEER_EXIT = 0.90

# Speed / curvature statistics
_SPEED_LOW_PCT = 0.35
_SPEED_HIGH_PCT = 0.70
_CURVATURE_HIGH_PCT = 0.70

# A segment whose total integrated |κ|·ds exceeds this threshold is
# classified as a corner even if its mean per-metre curvature is low.
# π/8 ≈ 22.5° — a gentle but meaningful curve at driving speeds.
_MIN_TOTAL_CURVATURE_RAD = 0.3927


def _segment_overrides(
    samples: list[dict[str, float]],
    objective: str,
    cfg: VehicleConfig,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Iterative coarsening: start with every sample as a segment, merge
    adjacent segments until no further merge can stay within both error
    tolerances.

    The algorithm is deterministic, starting-point-independent, and produces
    a locally-minimal segmentation — every possible merge of adjacent segments
    would violate at least one tolerance.
    """
    n = len(samples)
    if n == 0:
        return [], {}
    if n == 1:
        boundaries: list[float] = [0.0, 1.0]
    else:
        boundaries = _dp_segment(
            samples,
            max_vx_err=cfg.max_speed_error_mps,
            max_curv_err=cfg.max_curvature_error_radpm,
            min_seg_m=cfg.min_segment_length_m,
        )

    # ---- total closed-track length ----------------------------------------
    # Single source of truth, shared with ``_dp_segment`` so segment boundaries
    # and sample-to-segment assignment use identical normalisation.
    s_values = [s["s_m"] for s in samples]
    total_length = _total_track_length(s_values)
    inv_total = 1.0 / max(total_length, 1e-6)

    # ---- vehicle-aware thresholds ------------------------------------------
    curvlim = math.tan(cfg.max_steer_rad) / max(cfg.wheel_base_m, 1e-6)
    kappa_norm = curvlim * cfg.curvature_fraction
    brake_threshold = -(cfg.brake_max_mps2 * cfg.brake_accel_fraction)
    exit_threshold = cfg.ax_max_mps2 * cfg.exit_accel_fraction
    extreme_kappa = curvlim * _EXTREME_KAPPA_FRACTION

    speeds = [s["vx_mps"] for s in samples]
    curvatures = [abs(s["kappa_radpm"]) for s in samples]
    speed_low = _percentile(speeds, _SPEED_LOW_PCT)
    speed_high = _percentile(speeds, _SPEED_HIGH_PCT)
    curvature_high = max(
        _percentile(curvatures, _CURVATURE_HIGH_PCT),
        curvlim * _CURV_FLOOR_FRACTION,
    )

    # ---- classify each segment ---------------------------------------------
    counters: dict[str, int] = {
        "straight": 0,
        "brake": 0,
        "corner": 0,
        "brake_corner": 0,
        "exit": 0,
    }
    segments: list[dict[str, Any]] = []

    for i in range(len(boundaries) - 1):
        s0 = boundaries[i]
        s1 = boundaries[i + 1]
        local = [
            s
            for s in samples
            if s0 <= s["s_m"] * inv_total < s1
            or (
                i == len(boundaries) - 2
                and s["s_m"] * inv_total <= s1
            )
        ]
        if not local:
            local = [samples[min(i, n - 1)]]

        mean_speed = sum(s["vx_mps"] for s in local) / len(local)
        mean_curv = sum(abs(s["kappa_radpm"]) for s in local) / len(
            local
        )
        mean_ax = sum(s["ax_mps2"] for s in local) / len(local)
        max_curv = max(abs(s["kappa_radpm"]) for s in local)
        min_speed = min(s["vx_mps"] for s in local)

        # Total integrated curvature over the segment (radians turned).
        # A long sweeping bend with low per-metre κ still adds up.
        total_curv = 0.0
        for j in range(1, len(local)):
            ds = local[j]["s_m"] - local[j - 1]["s_m"]
            k_avg = 0.5 * (
                abs(local[j]["kappa_radpm"])
                + abs(local[j - 1]["kappa_radpm"])
            )
            total_curv += k_avg * ds

        is_braking = mean_ax < brake_threshold
        is_cornering = (
            mean_curv >= curvature_high
            or total_curv >= _MIN_TOTAL_CURVATURE_RAD
        )
        if is_braking and is_cornering:
            kind = "brake_corner"
        elif is_braking:
            kind = "brake"
        elif is_cornering:
            kind = "corner"
        elif mean_ax > exit_threshold:
            kind = "exit"
        else:
            kind = "straight"

        counters[kind] += 1
        parameters = _segment_parameters(
            kind,
            objective,
            mean_speed,
            min_speed,
            mean_curv,
            max_curv,
            mean_ax,
            speed_low,
            speed_high,
            cfg,
            kappa_norm=kappa_norm,
            extreme_kappa=extreme_kappa,
        )
        segments.append(
            {
                "s0": round(s0, 6),
                "s1": round(s1, 6),
                "name": f"{kind}_{counters[kind]}",
                "parameters": parameters,
            }
        )

    return segments, {
        "objective": objective,
        "segments": len(segments),
        "min_segment_length_m": cfg.min_segment_length_m,
        "max_speed_error_mps": cfg.max_speed_error_mps,
        "max_curvature_error_radpm": cfg.max_curvature_error_radpm,
        "speed_low_mps": round(speed_low, 3),
        "speed_high_mps": round(speed_high, 3),
        "curvature_high_radpm": round(curvature_high, 5),
        "kappa_norm_radpm": round(kappa_norm, 5),
        "brake_threshold_mps2": round(brake_threshold, 3),
        "exit_threshold_mps2": round(exit_threshold, 3),
    }


def _closing_gap(s_values: list[float]) -> float:
    """Median inter-sample spacing — used as the wrap-around gap of a closed track."""
    if len(s_values) < 2:
        return 0.0
    gaps = sorted(s_values[i] - s_values[i - 1] for i in range(1, len(s_values)))
    return gaps[len(gaps) // 2]


def _total_track_length(s_values: list[float]) -> float:
    """Closed-track length: last arc-length plus the wrap-around (median) gap."""
    if not s_values:
        return 0.0
    return s_values[-1] + _closing_gap(s_values)


def _dp_segment(
    samples: list[dict[str, float]],
    *,
    max_vx_err: float,
    max_curv_err: float,
    min_seg_m: float,
) -> list[float]:
    """Minimal contiguous segmentation of a closed trajectory.

    The track is duplicated to handle the circular topology.  For each start
    sample ``i`` we compute ``right[i]`` — the furthest sample ``j`` such that
    samples ``[i, j]`` stay within both the speed and curvature tolerances —
    using a proper sliding-window min/max (monotonic deques), so the window is
    exact and not over-estimated.  A segment ``[i, j]`` corresponds to a "jump"
    from cut ``i`` to cut ``j + 1``; the fewest jumps to cover one full lap is a
    jump-game-II / shortest-path problem on this DAG, solved greedily (each jump
    extended to the cut with the farthest onward reach — optimal for min jumps).
    The minimum over all starting offsets is taken.

    A final ``min_seg_m`` pass merges any too-short segments; because a minimum
    segment length is a hard constraint, this pass MAY produce a segment whose
    speed/curvature span exceeds the tolerances (it picks the cheapest such
    merge).  In other words: tolerances are honoured by the DP, but ``min_seg_m``
    can override them.

    Returns normalised boundary positions ``[0.0, …, 1.0]``.
    """
    n = len(samples)
    if n <= 1:
        return [0.0, 1.0]

    s_arr = [x["s_m"] for x in samples]
    vx_arr = [x["vx_mps"] for x in samples]
    ka_arr = [abs(x["kappa_radpm"]) for x in samples]
    total_length = _total_track_length(s_arr)

    # ---- duplicate for circular topology -----------------------------------
    s_dup = s_arr + [x + total_length for x in s_arr]
    vx_dup = vx_arr + vx_arr
    ka_dup = ka_arr + ka_arr
    m = 2 * n

    # ---- sliding window: right[i] = furthest j within both tolerances -------
    # Monotonic deques hold indices of the current window [i, j]:
    #   *_min_dq front = index of the window minimum, *_max_dq front = maximum.
    right = list(range(m))
    vx_min_dq: deque[int] = deque()
    vx_max_dq: deque[int] = deque()
    ka_min_dq: deque[int] = deque()
    ka_max_dq: deque[int] = deque()

    def _push(idx: int) -> None:
        while vx_min_dq and vx_dup[vx_min_dq[-1]] >= vx_dup[idx]:
            vx_min_dq.pop()
        vx_min_dq.append(idx)
        while vx_max_dq and vx_dup[vx_max_dq[-1]] <= vx_dup[idx]:
            vx_max_dq.pop()
        vx_max_dq.append(idx)
        while ka_min_dq and ka_dup[ka_min_dq[-1]] >= ka_dup[idx]:
            ka_min_dq.pop()
        ka_min_dq.append(idx)
        while ka_max_dq and ka_dup[ka_max_dq[-1]] <= ka_dup[idx]:
            ka_max_dq.pop()
        ka_max_dq.append(idx)

    j = -1
    for i in range(m):
        # Evict indices that have fallen off the left edge of the window.
        while vx_min_dq and vx_min_dq[0] < i:
            vx_min_dq.popleft()
        while vx_max_dq and vx_max_dq[0] < i:
            vx_max_dq.popleft()
        while ka_min_dq and ka_min_dq[0] < i:
            ka_min_dq.popleft()
        while ka_max_dq and ka_max_dq[0] < i:
            ka_max_dq.popleft()
        if j < i:
            j = i
            vx_min_dq.clear()
            vx_max_dq.clear()
            ka_min_dq.clear()
            ka_max_dq.clear()
            _push(i)
        # Extend the window as far as the tolerances allow.  The candidate span
        # is the exact min/max of [i, j] (deque fronts) combined with j+1.
        while j + 1 < m:
            cv = vx_dup[j + 1]
            ck = ka_dup[j + 1]
            vx_span = max(vx_dup[vx_max_dq[0]], cv) - min(vx_dup[vx_min_dq[0]], cv)
            ka_span = max(ka_dup[ka_max_dq[0]], ck) - min(ka_dup[ka_min_dq[0]], ck)
            if vx_span > max_vx_err or ka_span > max_curv_err:
                break
            _push(j + 1)
            j += 1
        right[i] = j

    # ---- fewest jumps to cover one lap, from every start (greedy = optimal) --
    best_segs = n + 1
    best_path: list[int] = []
    for start in range(n):
        target = start + n
        cuts_try: list[int] = [start]
        cur = start
        ok = True
        while cur < target:
            limit = min(right[cur] + 1, target)  # farthest next cut from `cur`
            if limit <= cur:  # cannot advance — should not happen (right>=cur)
                ok = False
                break
            if limit >= target:
                cuts_try.append(target)
                cur = target
                break
            # Choose the next cut with the farthest onward reach (min-jumps rule).
            best_k = cur + 1
            best_reach = right[best_k]
            for k in range(cur + 2, limit + 1):
                if right[k] > best_reach:
                    best_reach = right[k]
                    best_k = k
            cuts_try.append(best_k)
            cur = best_k
        if ok and len(cuts_try) - 1 < best_segs:
            best_segs = len(cuts_try) - 1
            best_path = cuts_try

    # ---- emit normalised boundaries ----------------------------------------
    if not best_path:
        return [0.0, 1.0]

    cuts: list[int] = list(best_path)

    # ---- enforce min_seg_m on the optimal path ------------------------------
    while True:
        short_i = -1
        short_len = float("inf")
        for i in range(len(cuts) - 1):
            seg_len = s_dup[cuts[i + 1] - 1] - s_dup[cuts[i]]
            if seg_len < short_len:
                short_len = seg_len
                short_i = i
        if short_len >= min_seg_m or len(cuts) <= 2:
            break

        def _merged_cost(k: int) -> float:
            a, b = cuts[k], cuts[k + 2] - 1
            vx_span = max(vx_dup[a : b + 1]) - min(vx_dup[a : b + 1])
            ka_span = max(ka_dup[a : b + 1]) - min(ka_dup[a : b + 1])
            return max(
                vx_span / max(max_vx_err, 1e-6),
                ka_span / max(max_curv_err, 1e-6),
            )

        candidates = []
        if short_i > 0:
            candidates.append(short_i - 1)
        if short_i < len(cuts) - 2:
            candidates.append(short_i)
        if not candidates:
            break
        best_k = min(candidates, key=_merged_cost)
        cuts.pop(best_k + 1)

    boundaries: list[float] = [0.0]
    for node in cuts[1:-1]:
        idx = (node - 1) % n
        boundaries.append(s_arr[idx] / total_length)
    boundaries.append(1.0)
    return boundaries



def _segment_parameters(
    kind: str,
    objective: str,
    mean_speed: float,
    min_speed: float,
    mean_curv: float,
    max_curv: float,
    mean_ax: float,
    speed_low: float,
    speed_high: float,
    cfg: VehicleConfig,
    kappa_norm: float = 0.12,
    extreme_kappa: float = 0.16,
) -> dict[str, float]:
    target_speed = max(
        cfg.min_speed_mps, min(cfg.v_max_mps, mean_speed)
    )
    curvature_ratio = min(1.0, mean_curv / max(kappa_norm, 1e-6))

    # ---- per-kind steering -------------------------------------------------
    _steer = {
        "straight": cfg.steer_straight,
        "brake": cfg.steer_brake,
        "corner": cfg.steer_corner,
        "brake_corner": cfg.steer_corner,
        "exit": cfg.steer_exit,
    }.get(kind, 0.92)

    # Post-hoc tightening for extreme curvature or very low speed
    if max_curv > extreme_kappa or min_speed < cfg.min_speed_mps + 0.5:
        _steer = min(_steer + 0.03, 0.98)

    parameters: dict[str, float] = {
        "target_speed_mps": round(target_speed, 3),
        "ld_velocity_ratio": round(
            max(0.45, 0.9 - 0.28 * curvature_ratio), 3
        ),
        "ld_lateral_error_ratio": round(
            1.0 + 0.35 * curvature_ratio, 3
        ),
        "ld_curvature_ratio": round(
            0.2 + 1.2 * curvature_ratio, 3
        ),
        "max_steer_rad": round(
            max(0.3, min(cfg.max_steer_rad, _steer * cfg.max_steer_rad)),
            3,
        ),
    }

    # ---- per-kind force / gain parameters ----------------------------------
    if kind in ("brake", "brake_corner"):
        parameters.update(
            {
                "max_brake": round(
                    min(
                        1.0,
                        0.55
                        + min(
                            0.35,
                            abs(mean_ax)
                            / max(cfg.brake_max_mps2, 1e-6),
                        ),
                    ),
                    3,
                ),
                "brake_kp": round(0.28 + 0.2 * curvature_ratio, 3),
                "max_throttle": 0.22,
            }
        )
    elif kind == "corner" or target_speed <= speed_low:
        parameters.update(
            {
                "max_throttle": round(
                    0.24 + 0.16 * (1.0 - curvature_ratio), 3
                ),
                "max_brake": round(
                    0.45 + 0.2 * curvature_ratio, 3
                ),
                "throttle_kp": round(
                    0.22 + 0.08 * (1.0 - curvature_ratio), 3
                ),
            }
        )
    elif kind == "exit" or mean_ax > cfg.ax_max_mps2 * 0.10:
        parameters.update(
            {
                "max_throttle": (
                    0.62 if objective == "mintime" else 0.5
                ),
                "throttle_kp": (
                    0.36 if objective == "mintime" else 0.3
                ),
                "max_brake": 0.35,
            }
        )
    else:  # straight (and anything unclassified)
        parameters.update(
            {
                "max_throttle": (
                    0.55 if objective == "mintime" else 0.45
                ),
                "max_brake": 0.35,
            }
        )

    # ---- high-speed throttle reduction -------------------------------------
    if mean_speed > speed_high and "max_throttle" in parameters:
        parameters["max_throttle"] = round(
            max(0.15, parameters["max_throttle"] * 0.7), 3
        )

    return parameters


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(
        len(ordered) - 1,
        max(0, int(round((len(ordered) - 1) * pct))),
    )
    return ordered[idx]


# ---------------------------------------------------------------------------
#  Raceline document validation
# ---------------------------------------------------------------------------


def _validate_raceline_doc(
    doc: dict[str, Any], schema: dict[str, Any] | None
) -> None:
    path = doc["closed_path"]
    first = path[0]
    last = path[-1]
    if math.hypot(first[0] - last[0], first[1] - last[1]) > 1e-6:
        raise RacelineOptimizationError(
            "raceline closed_path must be closed"
        )
    if jsonschema is not None and schema is not None:
        try:
            jsonschema.validate(doc, schema)
        except jsonschema.ValidationError as exc:
            raise RacelineOptimizationError(
                f"raceline schema validation failed: {exc.message}"
            ) from exc
