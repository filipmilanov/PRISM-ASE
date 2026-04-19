from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import Delaunay


LEFT_COLOR = 1
RIGHT_COLOR = 2


@dataclass(frozen=True)
class TrackLayout:
    all_cones: np.ndarray
    colors: np.ndarray
    start_position: np.ndarray
    start_orientation_rad: float

    @property
    def left_cones(self) -> np.ndarray:
        return self.all_cones[self.colors == LEFT_COLOR]

    @property
    def right_cones(self) -> np.ndarray:
        return self.all_cones[self.colors == RIGHT_COLOR]


@dataclass(frozen=True)
class Centerline:
    samples: np.ndarray
    headings: np.ndarray
    cumulative_lengths: np.ndarray
    total_length: float


def load_track_layout(track_path: str | Path) -> TrackLayout:
    data = json.loads(Path(track_path).read_text(encoding="utf-8"))

    xs = np.asarray(data["x"], dtype=float)
    ys = np.asarray(data["y"], dtype=float)
    colors = np.asarray(data["color"], dtype=np.uint8)
    if not (len(xs) == len(ys) == len(colors)):
        raise ValueError("track.json must provide x, y, and color arrays of equal length")

    cones = np.column_stack((xs, ys))
    start_position = np.asarray(data["start_position"], dtype=float)
    start_orientation_rad = math.radians(float(data["start_orientation"]))

    return TrackLayout(
        all_cones=cones,
        colors=colors,
        start_position=start_position,
        start_orientation_rad=start_orientation_rad,
    )


def build_centerline(layout: TrackLayout, target_spacing: float = 0.5) -> Centerline:
    midpoints = _build_midpoints(layout.left_cones, layout.right_cones)
    ordered_midpoints = _order_midpoints(
        midpoints,
        layout.start_position,
        layout.start_orientation_rad,
    )
    return _resample_periodic_spline(ordered_midpoints, target_spacing)


def interpolate_centerline(centerline: Centerline, arc_length: float) -> tuple[np.ndarray, float]:
    wrapped = arc_length % centerline.total_length
    idx = np.searchsorted(centerline.cumulative_lengths, wrapped, side="right") - 1
    idx = int(np.clip(idx, 0, len(centerline.samples) - 1))
    next_idx = (idx + 1) % len(centerline.samples)

    start_s = centerline.cumulative_lengths[idx]
    end_s = (
        centerline.total_length
        if next_idx == 0
        else centerline.cumulative_lengths[next_idx]
    )
    span = end_s - start_s if end_s > start_s else centerline.total_length - start_s
    ratio = 0.0 if span <= 1e-9 else (wrapped - start_s) / span

    position = (1.0 - ratio) * centerline.samples[idx] + ratio * centerline.samples[next_idx]
    heading = _interpolate_angle(centerline.headings[idx], centerline.headings[next_idx], ratio)
    return position, heading


def estimate_yaw_rate(centerline: Centerline, arc_length: float, linear_velocity: float) -> float:
    wrapped = arc_length % centerline.total_length
    idx = np.searchsorted(centerline.cumulative_lengths, wrapped, side="right") - 1
    idx = int(np.clip(idx, 0, len(centerline.samples) - 1))
    prev_idx = (idx - 1) % len(centerline.samples)
    next_idx = (idx + 1) % len(centerline.samples)

    heading_delta = _normalize_angle(centerline.headings[next_idx] - centerline.headings[prev_idx])
    chord = np.linalg.norm(centerline.samples[next_idx] - centerline.samples[prev_idx])
    if chord <= 1e-9:
        return 0.0
    return float(linear_velocity * heading_delta / chord)


def _build_midpoints(left_cones: np.ndarray, right_cones: np.ndarray) -> np.ndarray:
    track_edge_cones = np.vstack((left_cones, right_cones))
    delaunay = Delaunay(track_edge_cones)

    unique_edges: set[tuple[int, int]] = set()
    for simplex in delaunay.simplices:
        simplex = np.asarray(simplex, dtype=int)
        for start, end in ((0, 1), (1, 2), (0, 2)):
            a = int(simplex[start])
            b = int(simplex[end])
            if a != b:
                unique_edges.add(tuple(sorted((a, b))))

    split_index = len(left_cones)
    midpoints = []
    for a, b in unique_edges:
        a_left = a < split_index
        b_left = b < split_index
        if a_left == b_left:
            continue
        midpoint = (track_edge_cones[a] + track_edge_cones[b]) / 2.0
        midpoints.append(midpoint)

    if len(midpoints) < 8:
        raise ValueError("insufficient left/right midpoint candidates to build centerline")
    return np.asarray(midpoints, dtype=float)


def _order_midpoints(
    midpoints: np.ndarray,
    start_position: np.ndarray,
    start_orientation_rad: float,
) -> np.ndarray:
    remaining = midpoints.copy()
    start_index = int(np.argmin(np.linalg.norm(remaining - start_position, axis=1)))
    ordered = [remaining[start_index]]
    remaining = np.delete(remaining, start_index, axis=0)

    while len(remaining) > 0:
        current = ordered[-1]
        nearest_index = int(np.argmin(np.linalg.norm(remaining - current, axis=1)))
        ordered.append(remaining[nearest_index])
        remaining = np.delete(remaining, nearest_index, axis=0)

    ordered_array = np.asarray(ordered, dtype=float)
    tangent = ordered_array[1] - ordered_array[0]
    start_heading = np.asarray(
        [math.cos(start_orientation_rad), math.sin(start_orientation_rad)],
        dtype=float,
    )
    if float(np.dot(tangent, start_heading)) < 0.0:
        ordered_array = ordered_array[::-1]
        start_index = int(np.argmin(np.linalg.norm(ordered_array - start_position, axis=1)))
        ordered_array = np.roll(ordered_array, -start_index, axis=0)
    return ordered_array


def _resample_periodic_spline(points: np.ndarray, target_spacing: float) -> Centerline:
    closed_points = np.vstack((points, points[0]))
    segment_lengths = np.linalg.norm(np.diff(closed_points, axis=0), axis=1)
    cumulative = np.concatenate(([0.0], np.cumsum(segment_lengths)))
    total_length = float(cumulative[-1])
    if total_length <= 0.0:
        raise ValueError("track centerline has zero length")

    spline_x = CubicSpline(cumulative, closed_points[:, 0], bc_type="periodic")
    spline_y = CubicSpline(cumulative, closed_points[:, 1], bc_type="periodic")

    oversample_count = max(int(math.ceil(total_length * 20.0)), len(points) * 8, 512)
    oversample_s = np.linspace(0.0, total_length, num=oversample_count, endpoint=False)
    oversample_points = np.column_stack((spline_x(oversample_s), spline_y(oversample_s)))

    loop_points = np.vstack((oversample_points, oversample_points[0]))
    oversample_segment_lengths = np.linalg.norm(np.diff(loop_points, axis=0), axis=1)
    oversample_arc = np.concatenate(([0.0], np.cumsum(oversample_segment_lengths)))
    oversample_t = np.concatenate((oversample_s, [total_length]))

    sample_arc = np.arange(0.0, total_length, target_spacing)
    sample_t = np.interp(sample_arc, oversample_arc, oversample_t)
    samples = np.column_stack((spline_x(sample_t), spline_y(sample_t)))

    previous_samples = np.roll(samples, 1, axis=0)
    next_samples = np.roll(samples, -1, axis=0)
    tangents = next_samples - previous_samples
    headings = np.arctan2(tangents[:, 1], tangents[:, 0])

    step_lengths = np.linalg.norm(np.roll(samples, -1, axis=0) - samples, axis=1)
    cumulative_lengths = np.concatenate(([0.0], np.cumsum(step_lengths[:-1])))

    return Centerline(
        samples=samples,
        headings=headings,
        cumulative_lengths=cumulative_lengths,
        total_length=float(np.sum(step_lengths)),
    )


def _interpolate_angle(start: float, end: float, ratio: float) -> float:
    return start + ratio * _normalize_angle(end - start)


def _normalize_angle(angle: float) -> float:
    return math.atan2(math.sin(angle), math.cos(angle))
