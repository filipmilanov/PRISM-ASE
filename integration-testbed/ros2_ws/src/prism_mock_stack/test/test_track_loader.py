from __future__ import annotations

import math
from pathlib import Path

import numpy as np

from prism_mock_stack.track_loader import build_centerline, load_track_layout


TRACK_PATH = (
    Path(__file__).resolve().parents[1]
    / "tracks"
    / "track.json"
)


def test_track_loader_builds_expected_centerline() -> None:
    layout = load_track_layout(TRACK_PATH)
    centerline = build_centerline(layout, target_spacing=0.5)

    assert len(layout.left_cones) > 80
    assert len(layout.right_cones) > 80
    assert len(centerline.samples) > 150

    first_distance = np.linalg.norm(centerline.samples[0] - layout.start_position)
    assert first_distance < 3.0

    step_lengths = np.linalg.norm(np.roll(centerline.samples, -1, axis=0) - centerline.samples, axis=1)
    assert np.all(step_lengths > 0.0)
    assert np.allclose(step_lengths.mean(), 0.5, rtol=0.1)

    start_tangent = centerline.samples[1] - centerline.samples[0]
    end_tangent = centerline.samples[0] - centerline.samples[-1]
    start_tangent /= np.linalg.norm(start_tangent)
    end_tangent /= np.linalg.norm(end_tangent)
    assert float(np.dot(start_tangent, end_tangent)) > 0.95

    start_heading = np.array(
        [math.cos(layout.start_orientation_rad), math.sin(layout.start_orientation_rad)],
        dtype=float,
    )
    assert float(np.dot(start_tangent, start_heading)) > 0.0
