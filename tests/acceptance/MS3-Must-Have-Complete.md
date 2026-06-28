# MS3 — Must-Have Feature Set Complete; Competition-Mode Workflow Validated (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS3
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md).

## Contract acceptance criterion

> A user loads a RunConfiguration, edits racing-path geometry, defines sectors,
> applies sector-specific Pure Pursuit values, visualizes changes in 2D/3D, and
> exports a validated snapshot within the **20-minute** target workflow window.

**Operational Workflow Test:**

> - User completes the full offline engineering workflow on tablet/laptop using
>   recorded or simulated data.
> - NFR-4 (touch-friendly UI) verified.
> - Simulation replay and visualization workflows validated.

Deliverables: FR-05 (Sector Definition & Override), FR-07 (Embedded 3D
Visualization) and FR-08 (Real-Time Telemetry Overlay) complete; touch/iPad
operability verified; the integrated simulation + visualization workspace complete.

## Objective

Validate the **between-run reconfiguration workflow** as a single timed scenario:
an operator completes load → edit path → define sectors → apply sector-specific
values → 2D/3D review → export within **20 minutes**, **entirely via touch** on a
tablet, using recorded/simulated data — with the full 3D visualization and live
telemetry overlay in place.

## Scope

**Included:**

- Load a RunConfiguration
- Racing-path geometry edits (FR-04)
- Sector definition with sector-specific Pure Pursuit overrides (FR-05)
- Full embedded 3D visualization of the scene (FR-07)
- Real-time telemetry overlay during sim replay (FR-08)
- Export a validated snapshot (FR-06)
- Timed (≤ 20 min) and touch-only (NFR-4) execution; simulation replay validated

**Out of scope:**

- Configuration diff / snapshot comparison (FR-09) — MS4
- Final handover deliverables — MS4
- Live vehicle (recorded/simulated data only)

## System Under Test

| Component | Implementation | FR |
|-----------|----------------|----|
| Sector definition + override | `frontend/src/components/three-d-visualization/` + adapter `segment_overrides_json` | FR-05 |
| Embedded 3D visualization (complete) | `frontend/src/components/three-d-visualization/` | FR-07 |
| Real-time telemetry overlay | `frontend/src/components/telemetry-view/` | FR-08 |
| Path editor | `frontend/src/components/three-d-visualization/` | FR-04 |
| Snapshot save/load + export | `frontend/` RunConfiguration export routine | FR-06 |
| Parameter apply | `frontend/src/components/parameter-editor/` + `ros2-dv-stack/` | FR-02/01 |
| Target device | tablet (10"), Chrome/Safari, touch only (NFR-4) | — |

## Acceptance criteria

### Manual (the timed scenario)

**Prerequisites**

- Stack up on recorded/simulated data; tablet connected; connection badge
  **Connected**. Stopwatch ready. Pin the build SHA, browser+version, and device.

**Steps** (start the stopwatch at step 1; touch only — no mouse/keyboard):

1. **Load** a RunConfiguration.
2. Edit **racing-path geometry** (reposition waypoints); confirm 2D/3D update in sync.
3. **Define sectors** and set a **sector-specific Pure Pursuit override** on each.
4. **Apply** the sector-specific values; verify each takes effect.
5. Review the scene in the **3D visualization** with the **live telemetry overlay**
   during a simulation replay.
6. **Export a validated snapshot.**

**Pass criteria:**

- The whole sequence completes in **≤ 20 minutes**.
- Every action is reachable **by touch** on the tablet (NFR-4) — no mouse/keyboard.
- The 3D scene renders correctly and the telemetry overlay reflects the live
  stream (visual review — see the [3D manual protocol](../manual/3d-visualization-test-doc.md)).
- The exported snapshot is a valid RunConfiguration containing the edits.
- No console error / WebGL context-loss during the session (open DevTools).

**Teardown:** stop the stack; archive the exported snapshot + the recorded time and
device/SHA next to the milestone review notes.

### Automated

| Evidence | Where | FR/NFR |
|----------|-------|--------|
| Sector-override contract validated both ends (browser + adapter) | [`../frontend/three-d-visualization/segmentOverrideService.test.ts`](../frontend/three-d-visualization/segmentOverrideService.test.ts) + backend `test_segment_overrides` | FR-05 |
| Segment naming / wrap-around lookup / split geometry | [`../frontend/three-d-visualization/trackSegments.test.ts`](../frontend/three-d-visualization/trackSegments.test.ts) | FR-05/07 |
| ENU→three.js transforms, yaw | [`../frontend/three-d-visualization/coords.test.ts`](../frontend/three-d-visualization/coords.test.ts) | FR-07 |
| Telemetry normalisation, stamps, SceneState reducer | [`../frontend/telemetry-view/normalize.test.ts`](../frontend/telemetry-view/normalize.test.ts), [`sceneState.test.ts`](../frontend/telemetry-view/sceneState.test.ts) | FR-08 |
| Snapshot round-trip determinism (fingerprint) | [`../frontend/shared/trackFingerprint.test.ts`](../frontend/shared/trackFingerprint.test.ts) | FR-06 |
| 3D canvas contract (mounts, HUD text, camera modes, no WebGL errors) (E2E-2) | [`../e2e/three-d-visualization.spec.ts`](../e2e/three-d-visualization.spec.ts) | FR-07/08 |
| Export latency < 5 s with a large snapshot | _planned_ `tests/frontend/.../export.perf.test.ts` (see [NFR-3 roadmap](../nfr/NFR-Test-Strategy.md)) | NFR-3 |
| WebGL rendering correctness + touch + 20-min workflow | **manual only** — this protocol + [3D protocol](../manual/3d-visualization-test-doc.md) | FR-07 / NFR-4 |

**Pass criterion (automated):** the FR-05/07/08 logic tiers and E2E-2 pass. The
timed/touch scenario itself is owned by the manual tier by design.

## Status

**Planned.** FR-05/07/08 logic is covered by the runnable frontend tier today;
3D rendering correctness and the timed touch scenario are owned by the manual tier.
The NFR-3 export-latency test is blocked until the FR-06 RunConfiguration export
routine lands (see [NFR roadmap](../nfr/NFR-Test-Strategy.md)).
