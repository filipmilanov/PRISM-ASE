import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import pytest

pytest.importorskip("yaml")
pytest.importorskip("numpy")

from dv_raceline_optimizer.optimizer import (  # noqa: E402
    DEFAULT_OBJECTIVE,
    SUPPORTED_OBJECTIVES,
    TUM_MINTIME_AVAILABLE,
    RacelineOptimizationError,
    load_json_schema,
    load_vehicle_config,
    optimize_track_json,
)
from dv_raceline_optimizer.tum_solver.track_converter import (  # noqa: E402
    track_dict_to_tum_format,
)
from dv_raceline_optimizer.tum_solver.ggv_synthesizer import (  # noqa: E402
    synthesize_ggv_csvs,
)


# Paths -------------------------------------------------------------------
ROOT = Path(__file__).resolve().parents[5]
TRACK_SCHEMA = ROOT / "simulator" / "schemas" / "track.schema.json"
RACELINE_SCHEMA = ROOT / "ros2-dv-stack" / "schemas" / "raceline.schema.json"
VEHICLE_CONFIG = (
    ROOT
    / "ros2-dv-stack"
    / "ros2_ws"
    / "src"
    / "dv_raceline_optimizer"
    / "config"
    / "fsds_vehicle.yaml"
)
DEFAULT_TRACK = ROOT / "simulator" / "fsds" / "tracks" / "default_track.json"


# Helpers -----------------------------------------------------------------


def _load_cfg() -> Any:
    return load_vehicle_config(VEHICLE_CONFIG)


def _load_track_json() -> str:
    return DEFAULT_TRACK.read_text()


def _load_track_dict() -> dict[str, Any]:
    return json.loads(_load_track_json())


# ---------------------------------------------------------------------------
#  Unit tests – track converter
# ---------------------------------------------------------------------------


def test_track_converter_produces_valid_ndarray():
    cfg = _load_cfg()
    track = _load_track_dict()
    arr = track_dict_to_tum_format(track, cfg)
    assert arr.ndim == 2
    assert arr.shape[1] == 4  # x, y, w_right, w_left
    assert arr.shape[0] >= 4
    # Widths must be non-negative
    assert float(arr[:, 2].min()) >= 0.0  # w_right
    assert float(arr[:, 3].min()) >= 0.0  # w_left
    # At least one of the widths must be positive
    assert float(arr[:, 2].max()) > 0.0 or float(arr[:, 3].max()) > 0.0


# ---------------------------------------------------------------------------
#  Unit tests – ggv synthesizer
# ---------------------------------------------------------------------------


def test_ggv_synthesizer_creates_valid_csvs():
    cfg = _load_cfg()
    with TemporaryDirectory() as tmp:
        ggv_path, ax_path = synthesize_ggv_csvs(cfg, Path(tmp))
        assert ggv_path.exists()
        assert ax_path.exists()

        # Check ggv structure
        ggv_lines = ggv_path.read_text().strip().splitlines()
        assert len(ggv_lines) >= 2
        # The header is a '#'-prefixed comment so TUM's import_veh_dyn_info
        # (which reads with comments='#') skips it.
        assert ggv_lines[0].startswith("# v_mps")
        for line in ggv_lines[1:]:
            parts = line.split(",")
            assert len(parts) == 3  # vx, ax, ay
            assert float(parts[1]) >= 0.0  # ax
            assert float(parts[2]) >= 0.0  # ay

        # Check ax_max_machines structure
        ax_lines = ax_path.read_text().strip().splitlines()
        assert len(ax_lines) >= 2
        assert ax_lines[0].startswith("# v_mps")


# ---------------------------------------------------------------------------
#  Integration tests – full pipeline (requires TPH)
# ---------------------------------------------------------------------------

_tph_available = False
try:
    import trajectory_planning_helpers  # noqa: F401

    _tph_available = True
except ImportError:
    pass


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_supported_objectives_optimize_default_track():
    """Run every available objective against the default track."""
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    raceline_schema = load_json_schema(RACELINE_SCHEMA)
    track_json = _load_track_json()

    for objective in SUPPORTED_OBJECTIVES:
        raceline_json, segment_json = optimize_track_json(
            track_json, objective, cfg, track_schema, raceline_schema
        )
        raceline = json.loads(raceline_json)
        segments = json.loads(segment_json)

        # Basic schema conformance
        assert raceline["objective"] == objective
        assert raceline["frame_id"] == "fsds/map"
        assert len(raceline["closed_path"]) >= 4
        assert (
            raceline["closed_path"][0] == raceline["closed_path"][-1]
        ), f"{objective}: raceline not closed"

        # Samples
        assert len(raceline["samples"]) >= 3
        for field in (
            "s_m",
            "x_m",
            "y_m",
            "psi_rad",
            "kappa_radpm",
            "vx_mps",
            "ax_mps2",
        ):
            assert field in raceline["samples"][0], (
                f"{objective}: missing sample field {field}"
            )

        # Metadata
        meta = raceline["metadata"]
        assert meta["source"] == "TUMFTM global_racetrajectory_optimization"
        assert meta["vehicle_config_hash"] == cfg.hash
        assert meta["runtime_ms"] > 0
        assert meta["segment_partition"]["segments"] >= 1

        # Segment overrides
        assert len(segments) >= 1
        assert all(
            "target_speed_mps" in s["parameters"] for s in segments
        )
        speeds = [
            s["parameters"]["target_speed_mps"] for s in segments
        ]
        assert len(set(speeds)) > 1, (
            f"{objective}: all segments have same target speed"
        )
        param_names = {k for s in segments for k in s["parameters"]}
        assert "ld_curvature_ratio" in param_names
        assert "max_throttle" in param_names
        assert len(param_names - {"target_speed_mps"}) >= 3


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_default_objective_is_valid():
    assert DEFAULT_OBJECTIVE in SUPPORTED_OBJECTIVES


# ---------------------------------------------------------------------------
#  Tests that work without TPH
# ---------------------------------------------------------------------------


def test_invalid_objective_is_rejected():
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    try:
        optimize_track_json(
            _load_track_json(), "bad", cfg, track_schema
        )
    except RacelineOptimizationError as exc:
        assert "objective" in str(exc)
    else:
        raise AssertionError("invalid objective was accepted")


def test_mintime_absent_when_casadi_missing():
    """Mintime must NOT appear in SUPPORTED_OBJECTIVES without CasADi."""
    if TUM_MINTIME_AVAILABLE:
        pytest.skip("CasADi is installed — cannot verify absent case")
    assert "mintime" not in SUPPORTED_OBJECTIVES


def test_mintime_is_rejected_when_unavailable():
    """Calling optimize with 'mintime' must raise when it's unavailable."""
    if TUM_MINTIME_AVAILABLE:
        pytest.skip("CasADi is installed — mintime IS available")
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    with pytest.raises(RacelineOptimizationError, match="objective"):
        optimize_track_json(
            _load_track_json(), "mintime", cfg, track_schema
        )


def test_supported_objectives_non_empty():
    assert len(SUPPORTED_OBJECTIVES) >= 2  # shortest_path + mincurv
    assert "shortest_path" in SUPPORTED_OBJECTIVES
    assert "mincurv" in SUPPORTED_OBJECTIVES


def test_config_contains_tum_opts():
    cfg = _load_cfg()
    tum = cfg.raw.get("optimizer", {}).get("tum", {})
    assert tum, "optimizer.tum section is missing from fsds_vehicle.yaml"
    for key in ("k_reg", "s_reg", "stepsize_reg", "stepsize_interp_after_opt"):
        assert key in tum, f"Missing TUM param: {key}"


def test_config_contains_segment_tuning():
    cfg = _load_cfg()
    assert cfg.curvature_fraction > 0
    assert cfg.brake_accel_fraction > 0
    assert cfg.exit_accel_fraction > 0
    assert 0 < cfg.steer_straight < 1.0
    assert 0 < cfg.steer_corner < 1.0
    assert 0 < cfg.steer_brake < 1.0
    assert 0 < cfg.steer_exit < 1.0
    assert cfg.max_curvature_error_radpm > 0
    # Verify FSDS defaults produce the original hardcoded values
    curvlim = 0.698 / 1.55
    assert abs(cfg.curvature_fraction * curvlim - 0.12) < 0.02
    assert abs(cfg.brake_accel_fraction * 8.0 - 0.8) < 0.01
    assert abs(cfg.exit_accel_fraction * 4.0 - 0.6) < 0.01


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_segments_contain_brake_corner_for_tight_track():
    """A tight track with braking should produce brake_corner segments."""
    import numpy as np
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    raceline_schema = load_json_schema(RACELINE_SCHEMA)

    n = 80
    theta = np.linspace(0, 2 * np.pi, n, endpoint=False)
    r_x = 25.0 + 15.0 * np.sin(2 * theta)
    r_y = 25.0 + 15.0 * np.cos(2 * theta)
    cx = r_x * np.cos(theta)
    cy = r_y * np.sin(theta)
    cx_cl = np.append(cx, cx[0])
    cy_cl = np.append(cy, cy[0])
    left_x = cx + 3.0 * np.cos(theta + np.pi / 2)
    left_y = cy + 3.0 * np.sin(theta + np.pi / 2)
    right_x = cx - 3.0 * np.cos(theta + np.pi / 2)
    right_y = cy - 3.0 * np.sin(theta + np.pi / 2)
    track = {
        "name": "test_hairpin",
        "x": left_x.tolist() + right_x.tolist(),
        "y": left_y.tolist() + right_y.tolist(),
        "color": [1] * n + [2] * n,
        "centerline": [[float(x), float(y)] for x, y in zip(cx_cl, cy_cl)],
        "start_position": [float(cx[0]), float(cy[0])],
        "start_orientation": 0.0,
        "start_finish_line": [
            [float(cx[0]) - 1.0, float(cy[0])],
            [float(cx[0]) + 1.0, float(cy[0])],
        ],
    }
    track_json = json.dumps(track)

    raceline_json, segment_json = optimize_track_json(
        track_json, "shortest_path", cfg, track_schema, raceline_schema
    )
    segments = json.loads(segment_json)
    segment_names = [s["name"] for s in segments]
    has_corner = any("corner" in n for n in segment_names)
    assert has_corner, f"Expected corner/brake_corner, got {segment_names}"

    steer_values = {
        s["name"].split("_")[0]: s["parameters"]["max_steer_rad"]
        for s in segments
    }
    unique_steer = set(round(v, 3) for v in steer_values.values())
    assert len(unique_steer) >= 2, (
        f"Expected at least 2 distinct steering values, got {unique_steer}"
    )


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_metadata_contains_new_threshold_fields():
    """Metadata should include the vehicle-aware threshold values."""
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    raceline_schema = load_json_schema(RACELINE_SCHEMA)
    track_json = _load_track_json()

    from dv_raceline_optimizer.optimizer import optimize_track_json as _opt

    raceline_json, _ = _opt(
        track_json, "mincurv", cfg, track_schema, raceline_schema
    )
    meta = json.loads(raceline_json)["metadata"]["segment_partition"]
    assert "kappa_norm_radpm" in meta
    assert "brake_threshold_mps2" in meta
    assert "exit_threshold_mps2" in meta
    assert "max_curvature_error_radpm" in meta
    assert meta["kappa_norm_radpm"] > 0
    assert meta["max_curvature_error_radpm"] > 0


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_greedy_segmentation_adapts_to_track_length():
    """Short tracks should get fewer segments than long tracks at same tolerance."""
    import numpy as np
    cfg = _load_cfg()
    track_schema = load_json_schema(TRACK_SCHEMA)
    raceline_schema = load_json_schema(RACELINE_SCHEMA)

    def _make_oval(length_m: float) -> str:
        n = max(60, int(length_m / 1.5))
        theta = np.linspace(0, 2 * np.pi, n, endpoint=False)
        scale = length_m / (2 * np.pi * 30.0)  # reference radius
        r_x = 30.0 * scale
        r_y = 20.0 * scale
        cx = r_x * np.cos(theta); cy = r_y * np.sin(theta)
        cx_cl = np.append(cx, cx[0]); cy_cl = np.append(cy, cy[0])
        lx = cx + 3.0 * np.cos(theta + np.pi / 2)
        ly = cy + 3.0 * np.sin(theta + np.pi / 2)
        rx = cx - 3.0 * np.cos(theta + np.pi / 2)
        ry = cy - 3.0 * np.sin(theta + np.pi / 2)
        return json.dumps({
            "name": f"oval_{length_m:.0f}m",
            "x": lx.tolist() + rx.tolist(),
            "y": ly.tolist() + ry.tolist(),
            "color": [1] * n + [2] * n,
            "centerline": [[float(x), float(y)] for x, y in zip(cx_cl, cy_cl)],
            "start_position": [float(cx[0]), float(cy[0])],
            "start_orientation": 0.0,
            "start_finish_line": [[float(cx[0]) - 1.0, float(cy[0])], [float(cx[0]) + 1.0, float(cy[0])]],
        })

    short_track = _make_oval(350.0)   # ~350 m — gentle enough for splines
    long_track = _make_oval(700.0)    # ~700 m

    _, sj_short = optimize_track_json(short_track, "mincurv", cfg, track_schema, raceline_schema)
    _, sj_long = optimize_track_json(long_track, "mincurv", cfg, track_schema, raceline_schema)

    n_short = len(json.loads(sj_short))
    n_long = len(json.loads(sj_long))
    # A 2× longer track with the same tolerance should get more segments
    assert n_long >= n_short, (
        f"Expected longer track ({n_long}) >= shorter ({n_short}) segments"
    )
    # But not linearly — curvature limits keep it bounded
    assert n_long <= n_short * 3, (
        f"Segment count shouldn't explode: {n_short} → {n_long}"
    )


# ---------------------------------------------------------------------------
#  Segmenter DP — minimality (no TPH needed)
# ---------------------------------------------------------------------------


def _brute_min_segments(samples, max_vx_err, max_curv_err):
    """Reference O(n^3) circular min-partition, independent of _dp_segment.

    Counts the fewest contiguous segments tiling the closed track such that each
    segment's vx-span and |kappa|-span stay within tolerance.
    """
    n = len(samples)
    vx2 = [s["vx_mps"] for s in samples] * 2
    ka2 = [abs(s["kappa_radpm"]) for s in samples] * 2

    def feasible(i, j):
        sv, sk = vx2[i : j + 1], ka2[i : j + 1]
        return (max(sv) - min(sv) <= max_vx_err) and (
            max(sk) - min(sk) <= max_curv_err
        )

    best = n + 1
    for start in range(n):
        inf = n + 2
        dp = [inf] * (start + n + 1)
        dp[start] = 0
        for a in range(start, start + n):
            if dp[a] >= inf:
                continue
            for b in range(a, start + n):  # segment [a, b]
                if not feasible(a, b):
                    break  # span is monotonic in length → no longer feasible
                if dp[a] + 1 < dp[b + 1]:
                    dp[b + 1] = dp[a] + 1
        best = min(best, dp[start + n])
    return best


def test_dp_segment_matches_bruteforce_minimal():
    """The sliding-window segmenter must be exactly minimal (min_seg_m disabled)."""
    from dv_raceline_optimizer.optimizer import _dp_segment

    # A closed synthetic profile with several speed/curvature plateaus.
    vx = [12, 12, 12, 4, 4, 4, 8, 8, 12, 12, 6, 6, 6, 12, 12, 12]
    ka = [0.0, 0.0, 0.3, 0.3, 0.3, 0.0, 0.1, 0.1, 0.0, 0.0, 0.25, 0.25, 0.0, 0.0, 0.0, 0.0]
    samples = [
        {"s_m": float(i) * 5.0, "vx_mps": float(vx[i]),
         "kappa_radpm": float(ka[i]), "ax_mps2": 0.0,
         "x_m": 0.0, "y_m": 0.0, "psi_rad": 0.0}
        for i in range(len(vx))
    ]
    max_vx_err, max_curv_err = 2.0, 0.05

    boundaries = _dp_segment(
        samples, max_vx_err=max_vx_err, max_curv_err=max_curv_err, min_seg_m=0.0
    )
    got = len(boundaries) - 1
    expected = _brute_min_segments(samples, max_vx_err, max_curv_err)
    assert got == expected, f"segmenter not minimal: got {got}, optimal {expected}"


# ---------------------------------------------------------------------------
#  Speed-gated lateral-grip derate (velocity profile)
# ---------------------------------------------------------------------------


def _read_ggv_ay(cfg) -> Any:
    """Return (v_array, ay_array) from a synthesized ggv.csv for *cfg*."""
    import numpy as np

    with TemporaryDirectory() as tmp:
        ggv_path, _ = synthesize_ggv_csvs(cfg, Path(tmp))
        data = np.loadtxt(ggv_path, comments="#", delimiter=",")
    return data[:, 0], data[:, 2]  # v_mps, ay_max_mps2


def test_lateral_grip_derate_shapes_ggv():
    """ay is unchanged below v0, == ay_max*factor above v1, and non-increasing."""
    import numpy as np

    cfg = _load_cfg()
    v, ay = _read_ggv_ay(cfg)
    ay_phys = cfg.ay_max_mps2
    v0, v1, f = (
        cfg.lateral_derate_speed_mps,
        cfg.lateral_derate_full_speed_mps,
        cfg.lateral_grip_factor,
    )
    assert 0.0 < f < 1.0, "test expects an active derate in the shipped config"

    below = v <= v0
    above = v >= v1
    assert np.allclose(ay[below], ay_phys, atol=1e-6)
    assert np.allclose(ay[above], ay_phys * f, atol=1e-6)
    # Monotonic non-increasing across the whole speed range.
    assert np.all(np.diff(ay) <= 1e-9)


def test_lateral_grip_factor_one_is_noop():
    """factor == 1.0 reproduces the old flat ay_max (feature cleanly disabled)."""
    from dataclasses import replace

    import numpy as np

    cfg = replace(_load_cfg(), lateral_grip_factor=1.0)
    _, ay = _read_ggv_ay(cfg)
    assert np.allclose(ay, cfg.ay_max_mps2, atol=1e-6)


@pytest.mark.skipif(not _tph_available, reason="TPH not installed")
def test_derate_lowers_peak_corner_speed():
    """The derate must reduce fast-corner speed while leaving slow corners alone."""
    from dataclasses import replace

    import numpy as np

    cfg = _load_cfg()
    cfg_off = replace(cfg, lateral_grip_factor=1.0)
    track_schema = load_json_schema(TRACK_SCHEMA)
    raceline_schema = load_json_schema(RACELINE_SCHEMA)
    track_json = _load_track_json()

    def _peak_corner_speed(c) -> float:
        rj, _ = optimize_track_json(
            track_json, "mincurv", c, track_schema, raceline_schema
        )
        samples = json.loads(rj)["samples"]
        # Speed in meaningfully-curved sections only.
        curved = [s["vx_mps"] for s in samples if abs(s["kappa_radpm"]) > 0.05]
        return max(curved) if curved else 0.0

    peak_on = _peak_corner_speed(cfg)
    peak_off = _peak_corner_speed(cfg_off)
    assert peak_on < peak_off, (
        f"derate did not slow fast corners: on={peak_on:.2f} off={peak_off:.2f}"
    )
