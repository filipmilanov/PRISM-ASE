# Acceptance Tests

Milestone acceptance tests — the **top of the test pyramid**. Each one proves a
**cross-feature user workflow** for a delivery gate, expanded from the one-line
criterion in the Project Contract (§11, Working Structure & Project Plan) into a
runnable Objective / Scope / System-Under-Test / Manual + Automated procedure with
explicit pass criteria.

There are **4 milestones** (the plan was consolidated from 5 → 4 — see below).

## The four acceptance tests

| MS | Document | Headline criterion | Status |
|----|----------|--------------------|--------|
| MS1 | [MS1 — Integration Viability](MS1-Integration-Viability.md) | Parameter write reaches the ROS 2 backend; ≥ 20 cones stream into the browser | **Met** |
| MS2 | [MS2 — Edit-and-Apply Cycle](MS2-Edit-And-Apply-Cycle.md) | Load track, edit path, adjust PP params, 2D/3D sync, export snapshot, round-trip vs NFR-1 | Pending review |
| MS3 | [MS3 — Must-Have Complete](MS3-Must-Have-Complete.md) | Full between-run cycle with sectors + 3D + telemetry, touch-only, within **20 min** | Planned |
| MS4 | [MS4 — Final Validation & Handover](MS4-Final-Validation-And-Handover.md) | End-to-end incl. config diff + usability test (NFR-5) + handover package | Planned |

> **Plan change (5 → 4 milestones).** The old "Should-Have integrated" and "Final
> delivery" milestones are merged into **MS4 — Final Validation & Handover**, and
> 3D visualization (FR-07) + telemetry (FR-08) now land in **MS3**. The
> authoritative plan is Project Contract §11
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).

## How an acceptance test relates to the other tiers

An acceptance test is the **milestone-level, cross-feature workflow** proof. It does
not replace the lower tiers — it leans on them, and each document's **Automated**
section names exactly which artifacts supply the evidence:

- **Unit / component / contract** ([`../frontend/`](../frontend/), backend
  in-package) — the deterministic logic each FR depends on.
- **Integration** ([`../integration/`](../integration/)) — components working
  together over Zenoh (write/read/reject round-trip).
- **E2E** ([`../e2e/`](../e2e/)) — the critical browser journeys (E2E-1 parameter
  write = MS1 evidence; E2E-2 3D canvas = MS3 evidence).
- **Manual** ([`../manual/`](../manual/)) — WebGL/visual correctness, touch
  (NFR-4), and the timed tablet workflow that no automation substitutes for.
- **NFR** ([`../nfr/`](../nfr/)) — the measured numbers (NFR-1 latency, NFR-3
  export, NFR-9 portability) that several milestone pass criteria gate on.

## Format

Each document follows the same skeleton: **Contract acceptance criterion →
Objective → Scope → System Under Test → Acceptance criteria (Manual + Automated) →
Status.** Statuses are updated from the matching
[Milestone Reviews](../../26ss-ase-pr-qse-07.wiki/Milestone-Reviews.md) page as each
milestone is assessed.
