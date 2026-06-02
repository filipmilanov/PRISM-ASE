import json
import numpy as np
from pathlib import Path
from dataclasses import dataclass, field
from enum import Enum
from shapely.geometry import LineString

from .geometry import intersect_boundary


class Mode(Enum):
    EXPAND = 1
    EXTEND = 2
    RANDOM = 3


class SimType(Enum):
    JSON = 5
    SVG = 4


@dataclass
class Track:
    """Track conforming to schemas/track.schema.json."""

    name: str
    x: np.ndarray
    y: np.ndarray
    color: np.ndarray
    centerline: np.ndarray
    start_position: np.ndarray
    start_orientation: float
    start_finish_line: np.ndarray = field(
        default_factory=lambda: np.empty((0, 2))
    )

    @property
    def _left_mask(self) -> np.ndarray:
        return self.color == 1

    @property
    def _right_mask(self) -> np.ndarray:
        return self.color == 2

    def _left_cones(self) -> np.ndarray:
        return np.column_stack([self.x[self._left_mask], self.y[self._left_mask]])

    def _right_cones(self) -> np.ndarray:
        return np.column_stack([self.x[self._right_mask], self.y[self._right_mask]])

    def save(self, location: str | Path, sim_type: SimType | str = SimType.JSON):
        """Export track to JSON (track.schema.json compliant) or SVG."""
        path = Path(location)
        path.mkdir(parents=True, exist_ok=True)
        sim_type = SimType[sim_type.upper()] if isinstance(sim_type, str) else SimType(sim_type)

        if sim_type == SimType.JSON:
            data = {
                "name": self.name,
                "x": self.x.tolist(),
                "y": self.y.tolist(),
                "color": self.color.tolist(),
                "centerline": self.centerline.tolist(),
                "start_position": self.start_position.tolist(),
                "start_orientation": self.start_orientation,
                "start_finish_line": self.start_finish_line.tolist(),
            }
            with open(path / f"{self.name}.json", 'w') as f:
                json.dump(data, f, indent=2)

        elif sim_type == SimType.SVG:
            self._save_svg(path)

    def _save_svg(self, path: Path):
        """Render track as an SVG visualization."""
        left = self._left_cones()
        right = self._right_cones()
        orange_cones = self.start_finish_line if self.start_finish_line.size else np.empty((0, 2))
        all_pts = np.vstack([left, right, orange_cones]) if orange_cones.size else np.vstack([left, right])
        pad = 10.0
        min_x, min_y = all_pts.min(axis=0) - pad
        max_x, max_y = all_pts.max(axis=0) + pad

        def _polyline(cones):
            return " ".join(f"{x:.2f},{y:.2f}" for x, y in cones)

        lines = []
        lines.append(f'    <polyline points="{_polyline(np.vstack([left, left[0]]))}" fill="none" stroke="#2563eb" stroke-width="0.2"/>')
        lines.append(f'    <polyline points="{_polyline(np.vstack([right, right[0]]))}" fill="none" stroke="#eab308" stroke-width="0.2"/>')
        lines.append(f'    <polyline points="{_polyline(self.centerline)}" fill="none" stroke="#ffffff" stroke-width="0.15" stroke-dasharray="1,1"/>')
        cl_open = self.centerline[:-1]
        n_cl = len(cl_open)

        # Start line (red, perpendicular to centerline tangent at start)
        if orange_cones.size:
            sl_point = np.mean(orange_cones, axis=0)
            sl_idx = np.argmin(np.sum((cl_open - sl_point) ** 2, axis=1))
            prev_pt = cl_open[(sl_idx - 1) % n_cl]
            next_pt = cl_open[(sl_idx + 1) % n_cl]
            tang = next_pt - prev_pt
            tang_dir = tang / np.linalg.norm(tang)
            perp_dir = np.array([-tang_dir[1], tang_dir[0]])

            endpoints = []
            for boundary in (left, right):
                ring = np.vstack([boundary, boundary[0]])
                hit = intersect_boundary(ring, sl_point, perp_dir)
                endpoints.append(tuple(hit))

            if len(endpoints) == 2:
                lines.append(
                    f'    <line x1="{endpoints[0][0]:.2f}" y1="{endpoints[0][1]:.2f}" '
                    f'x2="{endpoints[1][0]:.2f}" y2="{endpoints[1][1]:.2f}" '
                    f'stroke="#dc2626" stroke-width="0.25"/>'
                )

        for cx, cy in left:
            lines.append(f'    <circle cx="{cx:.2f}" cy="{cy:.2f}" r="0.35" fill="#2563eb"/>')
        for cx, cy in right:
            lines.append(f'    <circle cx="{cx:.2f}" cy="{cy:.2f}" r="0.35" fill="#eab308"/>')
        for cx, cy in orange_cones:
            lines.append(f'    <circle cx="{cx:.2f}" cy="{cy:.2f}" r="0.5" fill="#f97316"/>')

        # Start position arrow (green)
        sp = self.start_position
        sp_idx = np.argmin(np.sum((cl_open - sp) ** 2, axis=1))
        p_prev = cl_open[(sp_idx - 1) % n_cl]
        p_next = cl_open[(sp_idx + 1) % n_cl]
        sp_tang = p_next - p_prev
        sp_tang_dir = sp_tang / np.linalg.norm(sp_tang)
        if orange_cones.size:
            if np.dot(sp_tang_dir, np.mean(orange_cones, axis=0) - sp) < 0:
                sp_tang_dir = -sp_tang_dir

        arrow_len = 3.0
        tip = sp + sp_tang_dir * arrow_len
        head_len = 0.8
        head_angle = np.radians(30)
        head_base = tip - sp_tang_dir * head_len
        head_perp = np.array([-sp_tang_dir[1], sp_tang_dir[0]]) * head_len * np.sin(head_angle)
        head_l = head_base + head_perp
        head_r = head_base - head_perp

        lines.append(
            f'    <line x1="{sp[0]:.2f}" y1="{sp[1]:.2f}" '
            f'x2="{head_base[0]:.2f}" y2="{head_base[1]:.2f}" '
            f'stroke="#22c55e" stroke-width="0.3"/>'
        )
        lines.append(
            f'    <polygon points="{tip[0]:.2f},{tip[1]:.2f} '
            f'{head_l[0]:.2f},{head_l[1]:.2f} '
            f'{head_r[0]:.2f},{head_r[1]:.2f}" '
            f'fill="#22c55e"/>'
        )
        lines.append(
            f'    <circle cx="{sp[0]:.2f}" cy="{sp[1]:.2f}" r="0.35" fill="#22c55e"/>'
        )

        svg = (
            f'<?xml version="1.0" encoding="utf-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" '
            f'viewBox="{min_x:.1f} {min_y:.1f} {max_x - min_x:.1f} {max_y - min_y:.1f}">\n'
            f'  <rect x="{min_x:.1f}" y="{min_y:.1f}" width="{max_x - min_x:.1f}" '
            f'height="{max_y - min_y:.1f}" fill="#0a0a0a"/>\n'
            f'  <g transform="translate(0, {min_y + max_y:.1f}) scale(1, -1)">\n'
            + "\n".join(lines) +
            f'\n  </g>\n</svg>\n'
        )
        (path / f"{self.name}.svg").write_text(svg)


def load_json(path: str | Path) -> Track:
    """Load a track from a track.schema.json compliant JSON file.

    Args:
        path: Path to the JSON file.

    Returns:
        Track object.
    """
    with open(path) as f:
        data = json.load(f)
    return Track(
        name=data["name"],
        x=np.asarray(data["x"], dtype=float),
        y=np.asarray(data["y"], dtype=float),
        color=np.asarray(data["color"], dtype=int),
        centerline=np.asarray(data["centerline"], dtype=float),
        start_position=np.asarray(data["start_position"], dtype=float),
        start_orientation=float(data["start_orientation"]),
        start_finish_line=np.asarray(data["start_finish_line"], dtype=float),
    )


def _normalize_input(track: Track | dict | str | Path) -> dict:
    """Normalize validate() input to a schema-conforming dict."""
    if isinstance(track, Track):
        return {
            "name": track.name,
            "x": track.x.tolist(),
            "y": track.y.tolist(),
            "color": track.color.tolist(),
            "centerline": track.centerline.tolist(),
            "start_position": track.start_position.tolist(),
            "start_orientation": track.start_orientation,
            "start_finish_line": track.start_finish_line.tolist(),
        }
    if isinstance(track, (str, Path)):
        with open(track) as f:
            track = json.load(f)
    if isinstance(track, dict):
        return track
    raise TypeError(f"Expected Track, dict, or path, got {type(track).__name__}")


def _reconstruct_boundaries(data: dict):
    """Reconstruct left and right boundary rings from flat cone arrays.

    Returns (left_ring, right_ring) as closed numpy arrays, or (None, None)
    if a boundary has fewer than 3 cones.
    """
    x = np.asarray(data["x"])
    y = np.asarray(data["y"])
    color = np.asarray(data["color"])
    centerline = np.asarray(data["centerline"])

    result = []
    for c_val in (1, 2):
        mask = color == c_val
        if mask.sum() < 3:
            result.append(None)
            continue
        pts = np.column_stack([x[mask], y[mask]])
        cl_dists = np.sum((pts[:, None, :] - centerline[None, :, :]) ** 2, axis=2)
        nearest_idx = np.argmin(cl_dists, axis=1)
        order = np.argsort(nearest_idx)
        pts = pts[order]
        pts = np.vstack([pts, pts[0]])
        result.append(pts)

    return tuple(result)


def validate(track: Track | dict | str | Path) -> dict[str, dict]:
    """
    Validate a track against Formula Student 2026 Trackdrive constraints.

    Accepts a Track object, a dict conforming to track.schema.json,
    or a path to a JSON file.

    Returns a dict of per-check results with keys:
        passed, value, limit, unit, detail
    """
    data = _normalize_input(track)
    results = {}

    # - Schema compliance ---
    schema_errors = []
    required = ["name", "x", "y", "color", "centerline",
                "start_position", "start_orientation", "start_finish_line"]
    for key in required:
        if key not in data:
            schema_errors.append(f"Missing required field: {key}")
    if not schema_errors:
        n = len(data["x"])
        if len(data["y"]) != n or len(data["color"]) != n:
            schema_errors.append("x, y, color arrays must have equal length")
        cl = np.asarray(data["centerline"])
        if cl.ndim != 2 or cl.shape[1] != 2 or cl.shape[0] < 4:
            schema_errors.append("centerline must be Nx2 with N >= 4")
        elif not np.allclose(cl[0], cl[-1]):
            schema_errors.append("centerline must be closed (first == last)")
        colors = set(data["color"])
        if colors - {1, 2, 3}:
            schema_errors.append("color values must be 1, 2, or 3")
    results["schema"] = {
        "passed": len(schema_errors) == 0,
        "value": 0,
        "limit": 0,
        "unit": "",
        "detail": "; ".join(schema_errors) if schema_errors else "Valid schema",
    }

    # - Cone spacing ---
    left_ring, right_ring = _reconstruct_boundaries(data)
    max_spacing = 0.0
    for ring in (left_ring, right_ring):
        if ring is not None and len(ring) > 1:
            dists = np.sqrt(np.sum(np.diff(ring, axis=0) ** 2, axis=1))
            # Skip the closure gap (last segment) — it spans the
            # start/finish line where big orange cones fill the gap.
            if len(dists) > 1:
                max_spacing = max(max_spacing, float(dists[:-1].max()))
            else:
                max_spacing = max(max_spacing, float(dists.max()))
    results["cone_spacing"] = {
        "passed": max_spacing <= 5.0 + 1e-9,
        "value": round(max_spacing, 3),
        "limit": 5.0,
        "unit": "m",
        "detail": f"Max consecutive cone spacing: {max_spacing:.3f} m (limit: 5.0 m)",
    }

    # - Track width ---
    min_width = 0.0
    if left_ring is not None and right_ring is not None:
        try:
            left_ls = LineString(left_ring)
            right_ls = LineString(right_ring)
            n_pts = 200
            fractions = np.linspace(0, 1, n_pts, endpoint=False)
            left_sampled = np.array([left_ls.interpolate(f, normalized=True).coords[0] for f in fractions])
            right_sampled = np.array([right_ls.interpolate(f, normalized=True).coords[0] for f in fractions])
            widths = np.sqrt(np.sum((right_sampled - left_sampled) ** 2, axis=1))
            min_width = float(widths.min())
        except Exception:
            min_width = 0.0
    results["track_width"] = {
        "passed": min_width >= 3.0 - 0.5,
        "value": round(min_width, 3),
        "limit": 3.0,
        "unit": "m",
        "detail": f"Min track width: {min_width:.3f} m (limit: 3.0 m, tolerance: 0.5 m)",
    }

    # - Lap length ---
    cl = np.asarray(data["centerline"])
    chord_lengths = np.sqrt(np.sum(np.diff(cl, axis=0) ** 2, axis=1))
    total_length = float(np.sum(chord_lengths))
    results["lap_length"] = {
        "passed": 200.0 <= total_length <= 500.0 + 1e-9,
        "value": round(total_length, 1),
        "limit": "200-500",
        "unit": "m",
        "detail": f"Lap length: {total_length:.1f} m (limit: 200-500 m)",
    }

    return results
