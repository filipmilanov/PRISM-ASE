import json
from pathlib import Path

import jsonschema
import numpy as np
import pytest

from random_track_generator import generate_track_from_length
import random_track_generator.track_generator as track_generator
from random_track_generator.track import load_json, validate, _reconstruct_boundaries
from random_track_generator.cli import main

ROOT = Path(__file__).resolve().parents[2]


def _all_track_points(track):
    return np.vstack([
        np.column_stack([track["x"], track["y"]]),
        np.asarray(track["centerline"]),
        np.asarray(track["start_finish_line"]),
    ])


def test_seed_is_deterministic():
    first = generate_track_from_length(250.0, seed=1)
    second = generate_track_from_length(250.0, seed=1)
    assert first == second
    assert first["name"] == "random_track"


def test_generated_track_validates_against_schema():
    schema = json.loads((ROOT / "schemas" / "track.schema.json").read_text())
    track = generate_track_from_length(250.0, seed=1)
    jsonschema.validate(instance=track, schema=schema)
    results = validate(track)
    for check_name, result in results.items():
        assert result["passed"], f"{check_name}: {result['detail']}"


def test_default_width_and_width_limits():
    assert track_generator.DEFAULT_TRACK_WIDTH == 5.0
    assert track_generator.MIN_TRACK_WIDTH == 3.0
    assert track_generator.MAX_TRACK_WIDTH == 7.0
    generate_track_from_length(200.0, seed=0, width=3.0)
    generate_track_from_length(200.0, seed=0, width=5.0)
    generate_track_from_length(200.0, seed=0, width=7.0)
    with pytest.raises(ValueError, match="width must be between"):
        generate_track_from_length(200.0, seed=0, width=2.99)
    with pytest.raises(ValueError, match="width must be between"):
        generate_track_from_length(200.0, seed=0, width=7.01)


@pytest.mark.parametrize("length,seed", [
    (200.0, 0),
    (250.0, 1),
    (300.0, 4),
    (350.0, 5),
    (400.0, 0),
    (500.0, 0),
])
def test_generated_track_stays_within_permissible_bounds(length, seed):
    track = generate_track_from_length(length, seed=seed)
    pts = _all_track_points(track)
    padding = track_generator.CONE_FOOTPRINT_PADDING
    assert np.all(pts[:, 0] >= track_generator.PERM_X_MIN + padding), \
        f"x below permissible: {pts[:, 0].min()}"
    assert np.all(pts[:, 0] <= track_generator.PERM_X_MAX - padding), \
        f"x above permissible: {pts[:, 0].max()}"
    assert np.all(pts[:, 1] >= track_generator.PERM_Y_MIN + padding), \
        f"y below permissible: {pts[:, 1].min()}"
    assert np.all(pts[:, 1] <= track_generator.PERM_Y_MAX - padding), \
        f"y above permissible: {pts[:, 1].max()}"


def test_centerline_is_closed():
    track = generate_track_from_length(250.0, seed=13)
    cl = track["centerline"]
    np.testing.assert_allclose(cl[0], cl[-1])


def test_length_out_of_range_rejected():
    with pytest.raises(ValueError):
        generate_track_from_length(50.0)
    with pytest.raises(ValueError):
        generate_track_from_length(1000.0)


def test_cli_generate_and_output(tmp_path):
    out = tmp_path / "track.json"
    assert main([
        "generate",
        "--length", "250.0",
        "--width", "5.0",
        "--seed", "1",
        "--output", str(out),
    ]) == 0
    data = json.loads(out.read_text())
    assert data["name"] == "random_track_1"


def test_cone_spacing_under_5m():
    track = generate_track_from_length(250.0, seed=1)
    left_ring, right_ring = _reconstruct_boundaries(track)
    for ring in (left_ring, right_ring):
        if ring is not None and len(ring) > 1:
            dists = np.sqrt(np.sum(np.diff(ring, axis=0) ** 2, axis=1))
            # Skip closure gap (spans start/finish line with big orange cones)
            non_closure = dists[:-1] if len(dists) > 1 else dists
            assert non_closure.max() <= 5.0 + 1e-6, f"Max spacing: {non_closure.max()}"


def test_default_track_width_is_5m():
    results = validate(generate_track_from_length(250.0, seed=1))
    assert results["track_width"]["value"] >= 4.5


def test_explicit_3m_track_width_is_supported():
    results = validate(generate_track_from_length(250.0, seed=1, width=3.0))
    assert results["track_width"]["value"] >= 2.5


def test_checked_in_default_track_fits_training_map():
    track = json.loads((ROOT / "fsds" / "tracks" / "default_track.json").read_text())
    assert track["name"] == "default_track"
    assert track_generator.track_fits_world(track)


def test_cli_validate_pass(tmp_path):
    out = tmp_path / "track.json"
    main(["generate", "--length", "250.0", "--seed", "1", "--output", str(out)])
    exit_code = main(["validate", str(out)])
    assert exit_code == 0


def test_cli_render(tmp_path):
    out = tmp_path / "track.json"
    main(["generate", "--length", "250.0", "--seed", "1", "--output", str(out)])
    svg_dir = tmp_path / "svg"
    exit_code = main(["render", str(out), "--output", str(svg_dir)])
    assert exit_code == 0
    svg = svg_dir / "random_track_1.svg"
    assert svg.exists()
    content = svg.read_text()
    assert "<svg" in content
    assert "</svg>" in content
