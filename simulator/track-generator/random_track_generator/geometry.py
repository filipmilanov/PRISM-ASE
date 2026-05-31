import numpy as np

def closest_node(node: np.ndarray, nodes: np.ndarray, k: int) -> int:
    """Return the index of the k-th closest node to `node` in `nodes`."""
    deltas = nodes - node
    distance = np.einsum('ij,ij->i', deltas, deltas)
    return np.argpartition(distance, k)[k]

def clockwise_sort(p: np.ndarray) -> np.ndarray:
    """Sort points in clockwise order around their centroid."""
    d = p - np.mean(p, axis=0)
    s = np.arctan2(d[:,0], d[:,1])
    return p[np.argsort(s),:]

def curvature(dx_dt: np.ndarray, d2x_dt2: np.ndarray, dy_dt: np.ndarray, d2y_dt2: np.ndarray) -> np.ndarray:
    """Compute signed curvature k = (x'y'' - y'x'') / (x'^2 + y'^2)^(3/2)."""
    return (dx_dt**2 + dy_dt**2)**-1.5 * (dx_dt * d2y_dt2 - dy_dt * d2x_dt2)

def arc_length(x: np.ndarray, y: np.ndarray, R: np.ndarray) -> float:
    """Arc length of each segment between consecutive points along a path.

    Uses the chord-length approximation arc = R * 2 * arcsin(d / (2R))
    for each consecutive pair in the input arrays.
    """
    x0, x1 = x[:-1], x[1:]
    y0, y1 = y[:-1], y[1:]
    R = R[:-1]

    distance = np.sqrt((x1 - x0)**2 + (y1 - y0)**2)
    theta = 2 * np.arcsin(0.5 * distance / R)
    arc_length = R * theta
    return arc_length

def intersect_boundary(boundary: np.ndarray, origin: np.ndarray, direction: np.ndarray) -> np.ndarray:
    """Find intersection of ray origin + t * direction with a boundary polyline.

    The boundary must be a closed ring (first == last or not - either is fine).
    Returns the intersection point nearest to the origin (smallest |t|).

    Args:
        boundary: Nx2 array of boundary points.
        origin: Ray origin (2,).
        direction: Ray direction (2,), not necessarily unit-length.

    Returns:
        Intersection point (2,) as a numpy array.

    Raises:
        ValueError: If no intersection is found.
    """
    best_t = float('inf')
    best_pt = None
    dir_x, dir_y = float(direction[0]), float(direction[1])
    ox, oy = float(origin[0]), float(origin[1])
    n = len(boundary)
    for i in range(n - 1):
        ax, ay = float(boundary[i][0]), float(boundary[i][1])
        bx, by = float(boundary[i + 1][0]), float(boundary[i + 1][1])
        seg_x = bx - ax
        seg_y = by - ay

        det = seg_x * dir_y - dir_x * seg_y
        if abs(det) < 1e-14:
            continue
        inv_det = 1.0 / det
        u = (dir_x * (ay - oy) - dir_y * (ax - ox)) * inv_det
        if 0 <= u <= 1:
            t = (seg_x * (ay - oy) - seg_y * (ax - ox)) * inv_det
            if abs(t) < abs(best_t):
                best_t = t
                best_pt = (ox + t * dir_x, oy + t * dir_y)
    if best_pt is None:
        raise ValueError("No intersection found between ray and boundary")
    return np.array(best_pt)


def transformation_matrix(displacement: tuple, angle: float):
    """
    Translate, then rotate around origin.

    Args:
        displacement: Distance to translate along both axes.
        angle: Angle in radians to rotate.

    Returns:
        3x3 transformation matrix.
    """
    c, s = np.cos(angle), np.sin(angle)
    R = np.array([
        [c, -s],
        [s,  c]
    ])
    tx, ty = R @ displacement

    return np.array([
        [c, -s, tx],
        [s,  c, ty],
        [0,  0,  1]
    ])
