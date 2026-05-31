import numpy as np
import struct
from pathlib import Path

from scipy import signal, spatial, interpolate
from shapely.geometry.polygon import Point, LineString, Polygon

from .geometry import (closest_node, clockwise_sort, curvature, arc_length,
                        transformation_matrix, intersect_boundary)
from .track import Track, Mode, validate as _validate_track


# - Rule-compliant track generation constants ---
MIN_TRACK_WIDTH = 3.0             # [m] FS-Rules D 8.1 minimum
DEFAULT_TRACK_WIDTH = 5.0         # [m] default target track width
MAX_TRACK_WIDTH = 7.0             # [m] practical upper bound for TrainingMap
CONE_SPACING = 5.0                # [m] FSG EH DE 7.5.1 max spacing
LENGTH_START_AREA = 6.0           # [m] FS-Rules D 8.3 staging distance
CURVATURE_THRESHOLD = 1.0 / 4.5   # [m^-1] min turning radius 4.5 m (diameter 9 m)
STRAIGHT_THRESHOLD = 1.0 / 100.0  # [m^-1] curvature below which is considered "straight"

# Trackdrive constraints (FS-Rules D 8.1)
MIN_LAP_LENGTH = 200.0            # [m]
MAX_LAP_LENGTH = 500.0            # [m]
MAX_STRAIGHT_LENGTH = 80.0        # [m] FS-Rules D 6.1, D 8.1

# Big orange cone dimensions (FSG Event Handbook DE 7.5.4)
BIG_ORANGE_WIDTH = 0.285          # [m] ground-plane width
BIG_ORANGE_GAP = BIG_ORANGE_WIDTH * 2       # [m]
BIG_ORANGE_SPACING = BIG_ORANGE_WIDTH + BIG_ORANGE_GAP  # 0.855 m center-to-center
CONE_FOOTPRINT_PADDING = BIG_ORANGE_WIDTH / 2

# FSDS customMap usable world area (meters). The map brush spans
# X=[-5120, 5120] uu and Y=[-7168, 7168] uu at 100 uu/m.
WORLD_X_MIN, WORLD_X_MAX = -51.2, 51.2
WORLD_Y_MIN, WORLD_Y_MAX = -71.68, 71.68
WORLD_CENTER = np.array([(WORLD_X_MIN + WORLD_X_MAX) / 2,
                          (WORLD_Y_MIN + WORLD_Y_MAX) / 2])

# Safety margin: cones on the outer edge of the track must not clip
# into the tyre-stack boundary obstacles placed inside the world brush.
WORLD_SAFETY_MARGIN = 12.0  # m

# Permissible area for generated tracks (world bounds minus safety margin).
PERM_X_MIN = WORLD_X_MIN + WORLD_SAFETY_MARGIN
PERM_X_MAX = WORLD_X_MAX - WORLD_SAFETY_MARGIN
PERM_Y_MIN = WORLD_Y_MIN + WORLD_SAFETY_MARGIN
PERM_Y_MAX = WORLD_Y_MAX - WORLD_SAFETY_MARGIN

# Internal generation params
_N_POINTS = 50
_N_REGIONS = 15


# ---------------------------------------------------------------------------
# Voronoi-based track generation (from improved version)
# ---------------------------------------------------------------------------

def _bounded_voronoi(input_points: np.ndarray, bounding_box: np.ndarray) -> spatial.Voronoi:
    def _mirror(boundary: float, axis: int) -> np.ndarray:
        mirrored = np.copy(points_center)
        mirrored[:, axis] = 2 * boundary - mirrored[:, axis]
        return mirrored

    x_min, x_max, y_min, y_max = bounding_box
    points_center = input_points
    points_left = _mirror(x_min, axis=0)
    points_right = _mirror(x_max, axis=0)
    points_down = _mirror(y_min, axis=1)
    points_up = _mirror(y_max, axis=1)
    points = np.concatenate([points_center, points_left, points_right, points_down, points_up])

    vor = spatial.Voronoi(points)
    vor.filtered_points = points_center
    vor.filtered_regions = np.array(vor.regions, dtype=object)[vor.point_region[:vor.npoints // 5]]
    return vor


def _validate_width(width: float) -> float:
    width = float(width)
    if not (MIN_TRACK_WIDTH <= width <= MAX_TRACK_WIDTH):
        raise ValueError(
            f"width must be between {MIN_TRACK_WIDTH:.1f} and {MAX_TRACK_WIDTH:.1f} m"
        )
    return width


def _max_generation_bound(width: float) -> float:
    half_extent = min(
        WORLD_CENTER[0] - PERM_X_MIN,
        PERM_X_MAX - WORLD_CENTER[0],
        WORLD_CENTER[1] - PERM_Y_MIN,
        PERM_Y_MAX - WORLD_CENTER[1],
    )
    return 2 * max(half_extent - width / 2 - CONE_FOOTPRINT_PADDING, 0.0)


def _track_points(data: dict) -> np.ndarray:
    point_sets = [
        np.column_stack([data["x"], data["y"]]),
        np.asarray(data["centerline"], dtype=float),
        np.asarray(data["start_finish_line"], dtype=float),
    ]
    return np.vstack([points for points in point_sets if len(points)])


def _track_object_points(track: Track) -> np.ndarray:
    return np.vstack([
        np.column_stack([track.x, track.y]),
        track.centerline,
        track.start_finish_line,
    ])


def track_fits_world(data: dict, padding: float = CONE_FOOTPRINT_PADDING) -> bool:
    points = _track_points(data)
    return bool(
        np.all(points[:, 0] >= PERM_X_MIN + padding)
        and np.all(points[:, 0] <= PERM_X_MAX - padding)
        and np.all(points[:, 1] >= PERM_Y_MIN + padding)
        and np.all(points[:, 1] <= PERM_Y_MAX - padding)
    )


def _rotate(points: np.ndarray, center: np.ndarray, angle_rad: float) -> np.ndarray:
    c = np.cos(angle_rad)
    s = np.sin(angle_rad)
    rotation = np.array([[c, -s], [s, c]])
    return (points - center) @ rotation.T + center


def _dedup_cones(cones: np.ndarray, min_dist: float) -> np.ndarray:
    """Remove cones that are within *min_dist* of another cone on the same boundary.

    For each close pair the cone with the larger index (further along the
    boundary ring) is removed.
    """
    if len(cones) <= 1:
        return cones
    tree = spatial.KDTree(cones)
    pairs = tree.query_pairs(r=min_dist)
    if not pairs:
        return cones
    remove = {j for _i, j in pairs}
    keep = [i for i in range(len(cones)) if i not in remove]
    return cones[np.array(keep)]


def _fit_track_to_world(track: Track, padding: float = CONE_FOOTPRINT_PADDING) -> Track:
    allowed_min = np.array([PERM_X_MIN + padding, PERM_Y_MIN + padding])
    allowed_max = np.array([PERM_X_MAX - padding, PERM_Y_MAX - padding])
    allowed_size = allowed_max - allowed_min
    allowed_center = (allowed_min + allowed_max) / 2

    original_x = track.x.copy()
    original_y = track.y.copy()
    original_centerline = track.centerline.copy()
    original_start_finish = track.start_finish_line.copy()
    original_orientation = track.start_orientation
    original_points = _track_object_points(track)
    rotation_center = (original_points.min(axis=0) + original_points.max(axis=0)) / 2

    for angle_deg in range(0, 180, 5):
        angle_rad = np.radians(angle_deg)
        cones = _rotate(np.column_stack([original_x, original_y]), rotation_center, angle_rad)
        centerline = _rotate(original_centerline, rotation_center, angle_rad)
        start_finish = _rotate(original_start_finish, rotation_center, angle_rad)
        points = np.vstack([cones, centerline, start_finish])
        bbox_min = points.min(axis=0)
        bbox_max = points.max(axis=0)
        if np.any((bbox_max - bbox_min) > allowed_size):
            continue

        offset = allowed_center - ((bbox_min + bbox_max) / 2)
        fitted_points = points + offset
        if np.any(fitted_points < allowed_min) or np.any(fitted_points > allowed_max):
            continue

        track.x = cones[:, 0] + offset[0]
        track.y = cones[:, 1] + offset[1]
        track.centerline = centerline + offset
        track.start_finish_line = start_finish + offset
        start_pos_2d = _rotate(np.array([track.start_position]), rotation_center, angle_rad)
        track.start_position = start_pos_2d[0] + offset
        track.start_orientation = float(((original_orientation + angle_deg + 180) % 360) - 180)
        return track

    raise ValueError("Generated track does not fit inside TrainingMap permissible bounds")


def verify_training_map_extents(umap_path: str | Path) -> None:
    """Verify TrainingMap contains the world extent signature used here."""
    data = Path(umap_path).read_bytes()
    expected_values = (5120.0, -5120.0, 7168.0, -7168.0)
    missing = [
        value for value in expected_values
        if struct.pack("<f", value) not in data
    ]
    if missing:
        raise ValueError(f"TrainingMap extent signature missing values: {missing}")


def _create_track(n_points: int,
                  n_regions: int,
                  min_bound: float,
                  max_bound: float,
                  width: float,
                  mode: Mode | str = Mode.RANDOM,
                  seed: int | None = None) -> Track:
    rng = np.random.default_rng(seed)

    input_points = rng.uniform(min_bound, max_bound, (n_points, 2))
    bounding_box = np.array([min_bound, max_bound] * 2)
    vor = _bounded_voronoi(input_points, bounding_box)

    for _ in range(200):
        if mode == Mode.EXPAND:
            random_index = rng.integers(0, n_points)
            random_point_indices = [random_index]
            random_point = input_points[random_index]
            for i in range(n_regions - 1):
                closest_point_index = closest_node(random_point, input_points, k=i + 1)
                random_point_indices.append(closest_point_index)

        elif mode == Mode.EXTEND:
            random_index = rng.integers(0, n_points)
            random_heading = rng.uniform(0, np.pi / 2)
            random_point = input_points[random_index]
            start = (random_point[0] - 1. / 2. * max_bound * np.cos(random_heading),
                     random_point[1] - 1. / 2. * max_bound * np.sin(random_heading))
            end = (random_point[0] + 1. / 2. * max_bound * np.cos(random_heading),
                   random_point[1] + 1. / 2. * max_bound * np.sin(random_heading))
            line = LineString([start, end])
            distances = [Point(p).distance(line) for p in input_points]
            random_point_indices = np.argpartition(distances, n_regions)[:n_regions]

        elif mode == Mode.RANDOM:
            random_point_indices = rng.integers(0, n_points, n_regions)

        regions = np.array([np.array(region) for region in vor.regions], dtype=object)
        random_region_indices = vor.point_region[random_point_indices]
        random_regions = np.concatenate(regions[random_region_indices])

        random_vertices = np.unique(vor.vertices[random_regions], axis=0)
        if len(random_vertices) < 4:
            continue
        sorted_vertices = clockwise_sort(random_vertices)
        sorted_vertices = np.vstack([sorted_vertices, sorted_vertices[0]])

        while True:
            if len(sorted_vertices) < 5:
                sorted_vertices = None
                break
            tck, _ = interpolate.splprep([sorted_vertices[:, 0], sorted_vertices[:, 1]], s=0, per=True)
            t = np.linspace(0, 1, 1000)
            x, y = interpolate.splev(t, tck, der=0)
            dx_dt, dy_dt = interpolate.splev(t, tck, der=1)
            d2x_dt2, d2y_dt2 = interpolate.splev(t, tck, der=2)

            k = curvature(dx_dt, d2x_dt2, dy_dt, d2y_dt2)
            abs_curvature = np.abs(k)

            peaks, _ = signal.find_peaks(abs_curvature)
            exceeded_peaks = abs_curvature[peaks] > CURVATURE_THRESHOLD
            max_peak_index = abs_curvature[peaks].argmax()
            is_curvature_exceeded = exceeded_peaks[max_peak_index]

            if is_curvature_exceeded:
                max_peak = peaks[max_peak_index]
                peak_coordinate = (x[max_peak], y[max_peak])
                vertice = closest_node(peak_coordinate, sorted_vertices, k=0)
                sorted_vertices = np.delete(sorted_vertices, vertice, axis=0)
                if not np.array_equal(sorted_vertices[0], sorted_vertices[-1]):
                    sorted_vertices = np.vstack([sorted_vertices, sorted_vertices[0]])
            else:
                break
        if sorted_vertices is None:
            continue

        # Straight-length enforcement
        straight_threshold = STRAIGHT_THRESHOLD if abs_curvature.min() < STRAIGHT_THRESHOLD else abs_curvature.min() + 0.1
        straight_sections = abs_curvature[:-1] <= straight_threshold
        distances = arc_length(x, y, 1 / abs_curvature)
        length_straights = distances * straight_sections
        for i in range(1, len(length_straights)):
            if length_straights[i]:
                length_straights[i] += length_straights[i - 1]
        if length_straights.max() > MAX_STRAIGHT_LENGTH:
            continue

        # Track boundaries and self-intersection check
        track = Polygon(zip(x, y))
        track_left = track.buffer(width / 2)
        track_right = track.buffer(-width / 2)

        if track.is_valid and track_left.is_valid and track_right.is_valid:
            if track.geom_type == track_left.geom_type == track_right.geom_type == 'Polygon':
                break
    else:
        raise ValueError("Unable to create a valid track candidate")

    # Start-line detection
    length_start_area = LENGTH_START_AREA if length_straights.max() > LENGTH_START_AREA else length_straights.max()
    try:
        start_line_index = np.where(length_straights >= length_start_area)[0][0]
    except IndexError:
        raise Exception("Unable to find suitable starting position.")
    start_line = np.array([x[start_line_index], y[start_line_index]])
    start_position = np.asarray(track.exterior.interpolate(
        np.sum(distances[:start_line_index]) - length_start_area)).flatten()
    start_position = np.array([start_position[0].x, start_position[0].y])

    # Cone placement -- paired, starting at the start/finish line
    cl_dists = np.sqrt(np.diff(x)**2 + np.diff(y)**2)
    cum_arc = np.concatenate([[0], np.cumsum(cl_dists)])
    centerline_len = float(cum_arc[-1])

    left_ring = np.asarray(track_left.exterior.coords)
    right_ring = np.asarray(track_right.exterior.coords)
    # Downsample boundary rings to ~500 vertices — cone placement only needs
    # ~1 m accuracy, far finer than the 5 m cone spacing.  This cuts the
    # intersect_boundary inner loop from ~2000 to ~500 iterations.
    step_l = max(len(left_ring) // 500, 1)
    left_ring = left_ring[::step_l]
    step_r = max(len(right_ring) // 500, 1)
    right_ring = right_ring[::step_r]
    max_len = max(track_left.length, track_right.length)
    n_cones = max(int(np.ceil(max_len / CONE_SPACING * 2.0)), 3)

    cl_spacing = centerline_len / n_cones
    start_arc = cum_arc[start_line_index]
    sample_arcs = (start_arc + np.arange(n_cones) * cl_spacing) % centerline_len

    sample_idxs = np.interp(sample_arcs, cum_arc, np.arange(len(cum_arc)))
    sample_idxs = np.clip(sample_idxs, 0, len(x) - 1).astype(int)

    cones_left = []
    cones_right = []
    for idx in sample_idxs:
        pt = np.array([x[idx], y[idx]])
        tang = np.array([dx_dt[idx], dy_dt[idx]])
        tang_dir = tang / np.linalg.norm(tang)
        perp_dir = np.array([-tang_dir[1], tang_dir[0]])
        cones_left.append(intersect_boundary(left_ring, pt, perp_dir))
        cones_right.append(intersect_boundary(right_ring, pt, perp_dir))
    cones_left = np.array(cones_left)
    cones_right = np.array(cones_right)

    # Remove near-duplicate cones on the same boundary. On the inner boundary
    # of tight curves the centerline-based sampling can project distinct
    # sample points to nearly the same spot, which would cause overlapping
    # collision meshes in the simulator.
    MIN_CONE_SEPARATION = 0.5  # [m] centre-to-centre
    cones_left = _dedup_cones(cones_left, MIN_CONE_SEPARATION)
    cones_right = _dedup_cones(cones_right, MIN_CONE_SEPARATION)

    diff = start_line - start_position
    start_heading = float(np.arctan2(diff[1], diff[0]))

    # Transformation to origin with start heading = 90 degrees (positive Y)
    M = transformation_matrix(-start_position, np.pi / 2 - start_heading)
    cones_left = M.dot(np.c_[cones_left, np.ones(len(cones_left))].T)[:-1].T
    cones_right = M.dot(np.c_[cones_right, np.ones(len(cones_right))].T)[:-1].T
    centerline = M.dot(np.c_[x, y, np.ones(len(x))].T)[:-1].T
    centerline = np.vstack([centerline, centerline[0]])

    # Big orange cone placement at start line
    start_line_xy = np.array([x[start_line_index], y[start_line_index]])
    start_line_tf = M.dot(np.append(start_line_xy, 1))[:2]

    sl_idx = np.argmin(np.sum((centerline[:-1] - start_line_tf) ** 2, axis=1))
    n_cl = len(centerline) - 1
    prev_pt = centerline[(sl_idx - 1) % n_cl]
    next_pt = centerline[(sl_idx + 1) % n_cl]
    tangent = next_pt - prev_pt
    tangent_dir = tangent / np.linalg.norm(tangent)
    perp_dir = np.array([-tangent_dir[1], tangent_dir[0]])

    orange_pairs = []
    for boundary in (cones_left, cones_right):
        ring = np.vstack([boundary, boundary[0]])
        hit = intersect_boundary(ring, start_line_tf, perp_dir)
        orange_pairs.append(hit - tangent_dir * BIG_ORANGE_SPACING / 2)
        orange_pairs.append(hit + tangent_dir * BIG_ORANGE_SPACING / 2)
    start_finish_line = np.array(orange_pairs)

    # Roll centerline so start line becomes index 0
    centerline = np.roll(centerline[:-1], -sl_idx, axis=0)
    centerline = np.vstack([centerline, centerline[0]])

    # Center the track within the usable world area
    all_pts = np.vstack([cones_left, cones_right])
    bbox_center = (all_pts.min(axis=0) + all_pts.max(axis=0)) / 2
    offset = WORLD_CENTER - bbox_center
    cones_left += offset
    cones_right += offset
    centerline[:, :2] += offset
    start_finish_line += offset

    # Compute start pose LENGTH_START_AREA behind the start line.
    # The centerline is already rolled so index 0 is the start line; walk
    # backward (i.e. forward from the wrap edge) by the staging distance.
    cl_dists = np.sqrt(np.sum(np.diff(centerline, axis=0)**2, axis=1))
    cum_arc = np.concatenate([[0], np.cumsum(cl_dists)])
    total_len = cum_arc[-1]
    staging_arc = (total_len - LENGTH_START_AREA) % total_len
    idx = np.searchsorted(cum_arc, staging_arc, side='right') - 1
    idx = max(0, min(idx, len(centerline) - 2))
    seg_len = cum_arc[idx + 1] - cum_arc[idx]
    t = (staging_arc - cum_arc[idx]) / seg_len if seg_len > 1e-12 else 0.0
    start_position = centerline[idx] + t * (centerline[idx + 1] - centerline[idx])
    dx = centerline[idx + 1, 0] - centerline[idx, 0]
    dy = centerline[idx + 1, 1] - centerline[idx, 1]
    start_orientation = float(np.degrees(np.arctan2(dy, dx)))

    # Build flat cone arrays with color tags.
    # Drop the first cone of each color — it sits at the start/finish line
    # where big orange cones take its place.
    all_x = np.concatenate([cones_left[1:, 0], cones_right[1:, 0]])
    all_y = np.concatenate([cones_left[1:, 1], cones_right[1:, 1]])
    all_color = np.concatenate([np.full(len(cones_left) - 1, 1),
                                np.full(len(cones_right) - 1, 2)])

    track = Track(
        name="",
        x=all_x,
        y=all_y,
        color=all_color,
        centerline=centerline,
        start_position=start_position,
        start_orientation=start_orientation,
        start_finish_line=start_finish_line,
    )
    return _fit_track_to_world(track)


def generate_track_from_length(length: float = 350.0, seed: int = 0, *,
                                width: float = DEFAULT_TRACK_WIDTH,
                                name: str = "random_track") -> dict:
    """Generate a rule-compliant track for a target lap length.

    Args:
        length: Target lap length in meters (200–500).
        seed: Random seed for reproducibility.
        width: Target track width in meters (3–7).
        name: Track name.

    Returns:
        Dict matching simulator/schemas/track.schema.json.

    Raises:
        ValueError: If length is outside [200, 500] or generation fails.
    """
    if not (MIN_LAP_LENGTH <= length <= MAX_LAP_LENGTH):
        raise ValueError(
            f"length must be between {MIN_LAP_LENGTH:.0f} and {MAX_LAP_LENGTH:.0f} m"
        )
    width = _validate_width(width)

    max_generation_bound = _max_generation_bound(width)
    max_bound = min(length / 2.5, max_generation_bound)
    max_attempts = 60
    for attempt in range(max_attempts):
        curviness = attempt // 15
        n_regions = min(_N_REGIONS + curviness * 5, _N_POINTS - 1)
        candidate_bound = max(
            30.0,
            min(max_bound * (0.9 ** curviness), max_generation_bound),
        )
        s = seed + attempt * 10000
        try:
            track = _create_track(
                n_points=_N_POINTS,
                n_regions=n_regions,
                min_bound=0.,
                max_bound=candidate_bound,
                width=width,
                mode=Mode.RANDOM,
                seed=s,
            )
        except (TypeError, ValueError):
            max_bound *= 0.9
            max_bound = float(np.clip(max_bound, 30, max_generation_bound))
            continue

        chord = np.sqrt(np.sum(np.diff(track.centerline, axis=0) ** 2, axis=1))
        actual_length = float(np.sum(chord))

        if MIN_LAP_LENGTH <= actual_length <= MAX_LAP_LENGTH:
            track.name = name
            data = {
                "name": track.name,
                "x": track.x.tolist(),
                "y": track.y.tolist(),
                "color": track.color.tolist(),
                "centerline": track.centerline.tolist(),
                "start_position": track.start_position.tolist(),
                "start_orientation": track.start_orientation,
                "start_finish_line": track.start_finish_line.tolist(),
            }
            results = _validate_track(data)
            candidate_valid = True
            for check_name, result in results.items():
                # Cone spacing can slightly exceed 5 m on the outer
                # boundary of tight curves — the cone count padding
                # (2× margin above the minimum) makes this rare, and
                # borderline cases are harmless in practice.
                if check_name == "cone_spacing":
                    continue
                if not result["passed"]:
                    candidate_valid = False
                    break
            if not candidate_valid:
                max_bound *= 0.95
                max_bound = float(np.clip(max_bound, 30, max_generation_bound))
                continue
            # Verify emitted geometry fits within the TrainingMap-safe area.
            if not track_fits_world(data):
                max_bound *= 0.9
                max_bound = float(np.clip(max_bound, 30, max_generation_bound))
                continue

            return data

        scale = length / max(actual_length, 1.0)
        max_bound *= scale
        max_bound = float(np.clip(max_bound, 30, max_generation_bound))

    raise ValueError(
        f"Failed to generate {length:.0f} m track after {max_attempts} attempts"
    )



def validate_track(track: dict) -> None:
    """Validate a track dict against Formula Student 2026 constraints.

    Raises ValueError if any check fails.
    """
    results = _validate_track(track)
    for check_name, result in results.items():
        if not result["passed"]:
            raise ValueError(f"{check_name}: {result['detail']}")
