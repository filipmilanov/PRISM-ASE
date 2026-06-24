# Backend Tests

The backend (the car-side ROS 2 stack) is tested **inside its own ROS 2 packages**
using the standard `colcon test` convention — tests live next to the code they
cover under each package's `test/` directory, not in this `tests/` tree. This
file is the **catalogue and run guide** for that coverage, plus the gap list.

> Why tests live in-package: `ament`/`colcon` discovers and links them against the
> package libraries and the `rclpy`/`rclcpp` runtime. Pulling them out here would
> break that wiring. The repo-root `tests/` tree owns the **host-driven** layers
> (frontend unit, cross-stack integration, browser e2e) that have no ROS 2.

## Existing coverage

### `dv_path_follower` (C++, GoogleTest via `ament_add_gtest`)

The Pure Pursuit controller — the primary FR-02 tuning target — has unit tests on
its pure control/geometry logic (no ROS 2 node spin needed):

| Test binary | File | Covers |
|-------------|------|--------|
| `test_pure_pursuit` | `test/test_pure_pursuit.cpp` | Straight-line → zero steering; lateral offset → correcting steering |
| `test_longitudinal_controller` | `test/test_longitudinal_controller.cpp` | PID throttle/brake, brake deadband, integrator reset, **anti-windup at saturation**, output clamping |
| `test_segment_overrides` | `test/test_segment_overrides.cpp` | `segment_overrides_json` schema validation, unsafe-param rejection, range checks, wrap-around segment lookup, global fallback (**FR-05**) |
| `test_track_processor` | `test/test_track_processor.cpp` | Closed-polyline validation: frame, min points, finiteness, closure, length, centerline alias |

**Cross-stack note:** `test_segment_overrides.cpp` and the frontend
[`segmentOverrideService.test.ts`](../frontend/three-d-visualization/segmentOverrideService.test.ts)
validate the **same** `segment_overrides_json` contract from both ends — the
browser is the first gate, the adapter is the authoritative gate (defense in
depth). The backend additionally enforces *physical* ranges (e.g. `max_steer_rad`
vs. the vehicle limit) that the shared JSON schema does not.

### `dv_raceline_optimizer` (Python, pytest)

| Test | File | Covers |
|------|------|--------|
| `test_track_converter_produces_valid_ndarray` | `test/test_optimizer.py` | Track → solver input array shape & non-negative track widths |
| `test_ggv_synthesizer_creates_valid_csvs` | same | GGV / ax-limit CSV generation format |
| `test_supported_objectives_optimize_default_track` | same | min-curvature & min-time objectives produce a closed path, varied speeds, per-segment params (skipped if TPH not installed) |
| `test_default_objective_is_valid`, `test_invalid_objective_is_rejected` | same | Objective enum validation |

### `dv_e2e_test` (Python, `launch_testing`)

| Test | File | Covers |
|------|------|--------|
| `TestFullLapPathFollowing` | `test/test_full_lap_path_following.py` | Full single-lap path following against FSDS; asserts the probe completes the lap and emits steady-speed diagnostics. This is the backend's **system-level** test (closest backend analogue to a UI e2e). |

## Running the backend tests

All run inside the ROS 2 container (no ROS 2 on the Windows/host dev machine):

```bash
# from ros2-dv-stack/  (build + test the whole workspace)
docker compose run --rm builder bash -lc '
  source /opt/ros/humble/setup.bash &&
  colcon build --packages-select dv_path_follower dv_raceline_optimizer &&
  colcon test --packages-select dv_path_follower dv_raceline_optimizer &&
  colcon test-result --verbose'
```

Single C++ suite, faster loop:

```bash
colcon test --packages-select dv_path_follower --ctest-args -R test_segment_overrides
```

The `launch_testing` lap test needs FSDS running; it is wired into the
`full_lap_test.launch.py` launch description and is exercised by CI rather than
the local inner loop.

## Gaps / candidate additions

| Area | Suggested test | Level |
|------|----------------|-------|
| Adapter parameter write-back (`GetParameters`/`SetParameters` over the service interface) | Out-of-range & wrong-type writes are rejected at the node boundary (complements the cross-stack [integration test](../integration/)) | unit/integration |
| `track_processor` | Open (non-closed) polyline handling and degenerate near-duplicate points | unit |
| Longitudinal controller | Behaviour across a `segment_overrides`-driven mid-lap parameter change | unit |
| Optimizer | Determinism: same track + config + objective → identical `vehicle_config_hash` and stable sample count | unit |

These are recommendations; the existing in-package suites are the source of truth
and should be extended there, with this catalogue kept in sync.
