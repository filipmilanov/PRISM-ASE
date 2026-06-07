"""Convert a PRISM cone-track JSON dict into TUM's [x, y, w_right, w_left] ndarray.

The width estimation uses the centerline polygon plus left (blue, color=1)
and right (yellow, color=2) cones.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from ..optimizer import VehicleConfig


def track_dict_to_tum_format(
    track: dict[str, Any],
    cfg: VehicleConfig,
) -> np.ndarray:
    """Convert a parsed + validated track dict into a TUM-format reference track.

    Returns:
        ndarray of shape ``(N, 4)`` with columns ``[x_m, y_m, w_tr_right_m, w_tr_left_m]``.
    """
    centerline = _closed_points(track["centerline"], "centerline")
    widths_left, widths_right, _ = _estimate_widths(centerline, track, cfg)
    n = len(centerline)
    x_m = np.array([p[0] for p in centerline], dtype=np.float64)
    y_m = np.array([p[1] for p in centerline], dtype=np.float64)
    w_right = np.array(widths_right, dtype=np.float64)
    w_left = np.array(widths_left, dtype=np.float64)
    return np.column_stack((x_m, y_m, w_right, w_left))


# ---------------------------------------------------------------------------
#  Internal helpers – kept self-contained to avoid coupling to optimizer.py
# ---------------------------------------------------------------------------

def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _closed_points(raw: list[list[float]], name: str) -> list[tuple[float, float]]:
    points = [(float(p[0]), float(p[1])) for p in raw]
    if len(points) < 4:
        raise ValueError(f"{name} must contain at least 4 points")
    return points


def _frame_from_neighbors(
    prev: tuple[float, float],
    nxt: tuple[float, float],
) -> tuple[float, float, float, float]:
    tx = nxt[0] - prev[0]
    ty = nxt[1] - prev[1]
    norm = math.hypot(tx, ty) or 1.0
    tx /= norm
    ty /= norm
    return tx, ty, -ty, tx


def _projected_side_width(
    point: tuple[float, float],
    tx: float,
    ty: float,
    nx: float,
    ny: float,
    candidates: list[tuple[float, float]],
    expected_sign: float,
) -> float:
    best_nearby: float | None = None
    best_any: float | None = None
    for candidate in candidates:
        dx = candidate[0] - point[0]
        dy = candidate[1] - point[1]
        lateral = dx * nx + dy * ny
        if lateral * expected_sign <= 0.0:
            continue
        width = abs(lateral)
        longitudinal = abs(dx * tx + dy * ty)
        best_any = width if best_any is None else min(best_any, width)
        if longitudinal <= 8.0:
            best_nearby = width if best_nearby is None else min(best_nearby, width)
    if best_nearby is not None:
        return best_nearby
    if best_any is not None:
        return best_any
    return min(_dist(point, c) for c in candidates) if candidates else 0.0


def _median(values: list[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[mid]
    return 0.5 * (ordered[mid - 1] + ordered[mid])


def _moving_average(values: list[float], window: int) -> list[float]:
    window = max(1, window)
    half = window // 2
    n = len(values)
    return [
        sum(values[(i + j) % n] for j in range(-half, half + 1)) / (2 * half + 1)
        for i in range(n)
    ]


def _nearest_distance(
    point: tuple[float, float],
    candidates: list[tuple[float, float]],
) -> float:
    if not candidates:
        return 0.0
    return min(_dist(point, c) for c in candidates)


def _estimate_widths(
    samples: list[tuple[float, float]],
    track: dict[str, Any],
    cfg: VehicleConfig,
) -> tuple[list[float], list[float], list[str]]:
    cones = [(float(x), float(y)) for x, y in zip(track["x"], track["y"])]
    colors = [int(c) for c in track["color"]]
    left_cones = [p for p, c in zip(cones, colors) if c == 1]
    right_cones = [p for p, c in zip(cones, colors) if c == 2]
    all_dists = [_nearest_distance(p, cones) for p in samples if cones]
    fallback = max(cfg.min_width_m, _median(all_dists) if all_dists else 2.5)
    warnings: list[str] = []
    if not left_cones or not right_cones:
        warnings.append("missing blue or yellow cones; used symmetric fallback width")

    widths_left: list[float] = []
    widths_right: list[float] = []
    for i, p in enumerate(samples):
        prev = samples[(i - 1) % len(samples)]
        nxt = samples[(i + 1) % len(samples)]
        tx, ty, nx, ny = _frame_from_neighbors(prev, nxt)
        widths_left.append(
            max(
                cfg.min_width_m,
                (
                    _projected_side_width(p, tx, ty, nx, ny, left_cones, expected_sign=1.0)
                    if left_cones
                    else fallback
                ),
            )
        )
        widths_right.append(
            max(
                cfg.min_width_m,
                (
                    _projected_side_width(p, tx, ty, nx, ny, right_cones, expected_sign=-1.0)
                    if right_cones
                    else fallback
                ),
            )
        )
    return (
        _moving_average(widths_left, cfg.width_smoothing_window),
        _moving_average(widths_right, cfg.width_smoothing_window),
        warnings,
    )
