# Acceptance Tests

Milestone acceptance tests — the **top of the test pyramid**. Each one proves a
**cross-feature user workflow** for a delivery gate, expanded from the one-line
criterion in the Project Contract (§11, Working Structure & Project Plan) into a
runnable Objective / Scope / System-Under-Test / Manual + Automated procedure with
explicit pass criteria.


## The four acceptance tests

| MS | Document | Headline criterion | Status |
|----|----------|--------------------|--------|
| MS1 | [MS1 — Integration Viability](MS1-Integration-Viability.md) | Parameter write reaches the ROS 2 backend; ≥ 20 cones stream into the browser | **Met** |
| MS2 | [MS2 — Edit-and-Apply Cycle](MS2-Edit-And-Apply-Cycle.md) | Load track, edit path, adjust PP params, 2D/3D sync, export snapshot, round-trip vs NFR-1 |  **Met**  |
| MS3 | [MS3 — Must-Have Complete](MS3-Must-Have-Complete.md) | Full between-run cycle with sectors + 3D + telemetry, touch-only, within **20 min** |  **Met**  |
| MS4 | [MS4 — Final Validation & Handover](MS4-Final-Validation-And-Handover.md) | End-to-end incl. config diff + usability test (NFR-5) + handover package |  **Met**  |

## Format

Each document follows the same skeleton: **Contract acceptance criterion →
Objective → Scope → System Under Test → Acceptance criteria (Manual + Automated) →
Status.** Statuses are updated from the matching
