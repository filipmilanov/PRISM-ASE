# MS2 — Full Edit-and-Apply Cycle Verified on Recorded Data (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS2
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md). Findings:
> [MS2 review](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews/MS2-Edit-And-Apply-Cycle.md).

## Contract acceptance criterion

> Using recorded or synthetic AutoX/FSDS data, a user loads a track configuration,
> edits racing-path geometry, adjusts Pure Pursuit parameters, visualizes changes
> in synchronized 2D/3D views, exports a snapshot, and confirms parameter write
> round-trip measured against NFR-1 (< 3 seconds).

Deliverables at this milestone: FR-01, FR-02, FR-03 and FR-04 complete, FR-06
(snapshot save/load) functionally complete, initial FR-07 (3D) integration, and
the FSDS-based workflow integrated.

## Objective

Verify the **complete edit → visualize → export → apply loop** end to end on
recorded/synthetic data: load a track, edit path geometry, adjust Pure Pursuit
parameters, see the change reflected in **synchronized 2D and 3D views**, export a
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

- Stack up on recorded/synthetic AutoX or FSDS data (`./run-prism-demo.sh`),
  connection badge **Connected**.

**Steps**

1. **Load** a track configuration from the recorded/synthetic data; confirm it
   renders in both the 2D editor and the 3D view.
2. Edit **racing-path geometry** (reposition ≥ 1 waypoint); confirm the 2D and 3D
   views update **in sync**.
3. Adjust at least one **Pure Pursuit** parameter (e.g. `target_speed_mps`).
4. **Export a snapshot**; confirm a well-formed RunConfiguration file is produced.
5. **Apply** the configuration. Start a stopwatch at the Apply click.
6. Stop the stopwatch when the **success confirmation** appears (adapter-confirmed,
   not optimistic). Record the elapsed time.
7. Confirm the applied value on the ROS 2 backend:

   ```bash
   docker compose -f ros2-dv-stack/docker-compose.yml exec -T adapter bash -lc \
     "source /opt/ros/humble/setup.bash && ros2 param get /dv_path_follower target_speed_mps"
   ```

**Pass criteria:**

- The load → edit → 2D/3D sync → export → apply loop completes without error.
- The exported snapshot is a valid RunConfiguration reflecting the edits.
- The applied parameter is confirmed on the ROS 2 backend (step 7).
- Recorded round-trip latency **< 3 s** (NFR-1). Record the number with device /
  network / build SHA per the [NFR strategy](../nfr/NFR-Test-Strategy.md).

**Teardown:** stop the stack.

### Automated

| Evidence | Where | FR/NFR |
|----------|-------|--------|
| Cone add/move/remove + undo/redo + live-vs-manual precedence | [`../frontend/cone-map/editorReducer.test.ts`](../frontend/cone-map/editorReducer.test.ts) | FR-03 |
| Track validation (overlap, self-intersection, boundary, colour rules) | [`../frontend/cone-map/trackValidation.test.ts`](../frontend/cone-map/trackValidation.test.ts) | FR-03 |
| Parameter validation (type / range / cross-param) | [`../frontend/parameter-editor/validateParam.test.ts`](../frontend/parameter-editor/validateParam.test.ts) | FR-02 |
| ENU→three.js transforms, segmentation (2D/3D sync math) | [`../frontend/three-d-visualization/coords.test.ts`](../frontend/three-d-visualization/coords.test.ts), [`trackSegments.test.ts`](../frontend/three-d-visualization/trackSegments.test.ts) | FR-04/07 |
| Snapshot determinism (fingerprint) | [`../frontend/shared/trackFingerprint.test.ts`](../frontend/shared/trackFingerprint.test.ts) | FR-06 |
| Write/read/reject round-trip through the full stack | [`../integration/test_parameter_roundtrip.py`](../integration/test_parameter_roundtrip.py) | FR-01 |
| Browser apply journey (E2E-1) | [`../e2e/parameter-write.spec.ts`](../e2e/parameter-write.spec.ts) | FR-02 |
| NFR-1 latency distribution (p50/p95) | _planned_ `tests/perf/param_latency.spec.ts` (see [NFR roadmap](../nfr/NFR-Test-Strategy.md)) | NFR-1 |

Manual counterparts: [parameter-editor](../manual/parameter-editor-test-doc.md),
the track-editor protocol, and [3D visualization](../manual/3d-visualization-test-doc.md).

**Pass criterion (automated):** the integration round-trip and E2E-1 pass against
the recorded-data stack, and the perf spec records p95 latency < 3 s.

## Status

**Pending milestone review.** FR-01/02/03/04 logic is covered by the runnable
frontend tier today; the round-trip + NFR-1 measurement and the snapshot-export
timing depend on the stack-launcher wiring (integration/e2e skeletons), the planned
perf spec, and the FR-06 export routine. Record outcomes in the
[MS2 findings page](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews/MS2-Edit-And-Apply-Cycle.md).
