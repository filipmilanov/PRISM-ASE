# MS2 — Full Edit-and-Apply Cycle Verified on Recorded Data (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS2
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md). Findings:
> [MS2 review](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews/MS2-Edit-And-Apply-Cycle.md).

## Contract acceptance criterion

> Using synthetic FSDS data, a user loads a track configuration,
> edits racing-path geometry, adjusts Pure Pursuit parameters, visualizes changes
> in synchronized 3D views, exports a snapshot, and confirms parameter write
> round-trip measured against NFR-1 (< 3 seconds).

## Objective

Verify the **complete edit → visualize → export → apply loop** end to end on
simulator data: load a track, edit path geometry, adjust Pure Pursuit
parameters, see the change reflected in **synchronized 3D views**, export a
snapshot, and confirm the parameter round-trip latency against **NFR-1 (< 3 s)**.

## Scope

**Included:**

- Load a track configuration from recorded/synthetic AutoX/FSDS data
- Racing-path geometry editing (FR-04) + cone-map editing (FR-03)
- Pure Pursuit parameter edit + apply round-trip (FR-02 / FR-01)
- Synchronized 2D / 3D visualization of the edits (FR-07 initial)
- Snapshot export (FR-06)
- Round-trip latency measurement against NFR-1

**Out of scope:**

- Sector overrides (FR-05) and the full 20-minute timed tablet workflow — MS3
- Configuration diff (FR-09) — MS4

## System Under Test

| Component | Implementation | FR |
|-----------|----------------|----|
| Parameter Tuning panel | `frontend/src/components/parameter-editor/` | FR-02 |
| Cone-Map / track editor | `frontend/src/components/cone-map/` | FR-03 |
| Path / raceline editing | `frontend/src/components/three-d-visualization/` | FR-04 |
| Snapshot save/load + export | `frontend/` RunConfiguration export routine | FR-06 |
| Embedded 3D view (initial) | `frontend/src/components/three-d-visualization/` | FR-07 |
| Zenoh router + adapter | `ros2-dv-stack/` | FR-01 |
| Data source | recorded `.mcap` AutoX bag or FSDS (`./run-fsds-only.sh`) | — |

## Acceptance criteria

### Manual

**Prerequisites**

- Start the simulator (`./run-prism-demo.sh`)

**Steps**

1. **Load** a track configuration from the recorded/synthetic data; confirm it
   renders in both the 2D editor and the 3D view.
2. Edit **racing-path geometry** (reposition ≥ 1 waypoint); confirm 3D
   views update **in sync**.
3. Adjust at least one **Pure Pursuit** parameter (e.g. `target_speed_mps`).
4. **Export a snapshot**; confirm a well-formed RunConfiguration file is produced.
5. **Apply** the configuration. Start a stopwatch at the Apply click.
6. Stop the stopwatch when the **success confirmation** appears (adapter-confirmed,
   not optimistic). Record the elapsed time.
7. Confirm the applied value on the ROS 2 backend:

   ```bash
   docker compose -p prism-demo-dv -f ros2-dv-stack/docker-compose.yml exec -T dv-path-follower bash -lc \
  'source /opt/ros/$ROS_DISTRO/setup.bash && source /opt/dv/ros2_ws/install/setup.bash && ros2 param get /dv_path_follower target_speed_mps'
   ```

**Pass criteria:**

- The load → edit → 2D/3D sync → export → apply loop completes without error.
- The exported snapshot is a valid RunConfiguration reflecting the edits.
- The applied parameter is confirmed on the ROS 2 backend (step 7).
- Recorded round-trip latency **< 3 s** (NFR-1). 

**Teardown:** stop the stack.

## Status: Passed

