"""Synthesize ``ggv.csv`` and ``ax_max_machines.csv`` from a ``VehicleConfig``.

The TUM pipeline requires these two CSV files to compute the velocity profile.
We generate realistic-enough approximations from the flat limits stored in the
YAML vehicle config so no hand-tuned CSV files need to be shipped.
"""

from __future__ import annotations

import numpy as np
from pathlib import Path

from ..optimizer import VehicleConfig


def synthesize_ggv_csvs(
    cfg: VehicleConfig,
    out_dir: Path,
) -> tuple[Path, Path]:
    """Write ``ggv.csv`` and ``ax_max_machines.csv`` into *out_dir*.

    Returns:
        ``(ggv_path, ax_max_machines_path)``.
    """
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    ggv_path = out_dir / "ggv.csv"
    ax_max_machines_path = out_dir / "ax_max_machines.csv"
    _write_ggv(cfg, ggv_path)
    _write_ax_max_machines(cfg, ax_max_machines_path)
    return ggv_path, ax_max_machines_path


# ---------------------------------------------------------------------------
#  Internal helpers
# ---------------------------------------------------------------------------

def _velocity_grid(v_max_mps: float, num: int = 150) -> np.ndarray:
    return np.linspace(0.0, v_max_mps, num=num, dtype=np.float64)


def _write_ggv(cfg: VehicleConfig, path: Path) -> None:
    v = _velocity_grid(cfg.v_max_mps)

    # Longitudinal: flat up to ~70% v_max, then gentle quadratic roll-off
    ax_max = np.full_like(v, cfg.ax_max_mps2, dtype=np.float64)
    v_thresh = 0.7 * cfg.v_max_mps
    mask = v > v_thresh
    if mask.any() and cfg.v_max_mps > 1e-6:
        ax_max[mask] = cfg.ax_max_mps2 * (
            1.0 - 0.30 * ((v[mask] - v_thresh) / (0.3 * cfg.v_max_mps)) ** 2
        )

    # Lateral: physical friction-circle cap (TUM's vel profile handles combined
    # limits), DERATED at high speed by a speed-gated grip-utilization factor.
    # This lowers planned speed only in fast corners (high-speed straights demand
    # ~0 lateral grip) so Pure Pursuit can track them without drifting wide into
    # the outer cones.  g(v): 1.0 below v0, linear ramp to factor over [v0, v1],
    # constant factor above v1.
    grip = np.interp(
        v,
        [0.0, cfg.lateral_derate_speed_mps, cfg.lateral_derate_full_speed_mps],
        [1.0, 1.0, cfg.lateral_grip_factor],
    )
    ay_max = cfg.ay_max_mps2 * grip

    header = "# v_mps,ax_max_mps2,ay_max_mps2\n"
    data = np.column_stack((v, ax_max, ay_max))
    with open(path, "w") as fh:
        fh.write(header)
        np.savetxt(fh, data, delimiter=",", fmt="%.6f")


def _write_ax_max_machines(cfg: VehicleConfig, path: Path) -> None:
    v = _velocity_grid(cfg.v_max_mps)
    ax = np.full_like(v, cfg.ax_max_mps2, dtype=np.float64)

    header = "# v_mps,ax_max_machines_mps2\n"
    data = np.column_stack((v, ax))
    with open(path, "w") as fh:
        fh.write(header)
        np.savetxt(fh, data, delimiter=",", fmt="%.6f")
