# MS3 — Must-Have Feature Set Complete; Competition-Mode Workflow Validated (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS3
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md).

## Contract acceptance criterion

> A user loads a RunConfiguration, edits racing-path geometry, defines sectors,
> applies sector-specific Pure Pursuit values, visualizes changes in 3D, and
> exports a validated snapshot within the **20-minute** target workflow window.

**Operational Workflow Test:**

> - User completes the full offline engineering workflow on tablet/laptop using
>   simulated data.
> - NFR-4 (touch-friendly UI) verified.
> - Simulation and visualization workflows validated.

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

- Stack up on simulated data; tablet connected; connection badge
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

## Status: Passed