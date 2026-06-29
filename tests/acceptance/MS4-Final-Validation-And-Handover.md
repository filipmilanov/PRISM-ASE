# MS4 — Final Validation & Handover (Acceptance Test)

> Milestone acceptance test. Source criterion: Project Contract §11 (Working
> Structure & Project Plan) → MS4
> ([wiki](../../26ss-ase-pr-qse-07.wiki/Project-Contract/11-Working-Structure-&-Project-Plan.md)).
> Index: [tests/acceptance](README.md).

## Contract acceptance criterion

> User completes the full end-to-end engineering workflow, including configuration
> comparison, visualization review, snapshot export, and deployment preparation
> within the target workflow time.

Deliverables: FR-09 (Configuration Diff View) complete; final bug fixing and
integration polish; documentation (wiki, API docs, ADRs); review report and
presentation materials; final usability and validation testing; sponsor handover
package.

## Objective

Confirm the delivered system is **release-ready**: the full operational workflow —
now including **configuration comparison (diff)**, **visualization review**,
**snapshot export**, and **deployment preparation** — passes within the target
time, the **novice usability test (NFR-5)** is completed, and every handover
deliverable is in place.

## Scope

**Included:**

- The complete end-to-end engineering workflow (MS3 workflow + config comparison +
  deployment prep), within the target window
- Configuration diff / side-by-side snapshot comparison (FR-09)
- Cross-browser / portability smoke (NFR-9) and the NFR measurement matrix recorded
- Completeness of the handover package (docs, ADRs, demo, review report)

**Out of scope:**

- New functional scope beyond FR-09 (MS4 is validation, polish, and handover)

## System Under Test

| Component | Implementation | FR |
|-----------|----------------|----|
| Configuration Diff View | `frontend/src/components/config-diff/` + `frontend/src/lib/configDiff.ts` | FR-09 |
| (plus the full MS3 Must-Have SUT) | see [MS3](MS3-Must-Have-Complete.md) | FR-01…08 |
| Deliverables | README, wiki, API docs, ADRs, demo video, review report | — |

## Acceptance criteria

### Manual — end-to-end release run

**Prerequisites:** release build deployed; stack up on recorded data; a previously
saved snapshot available for comparison; tablet/laptop. Pin the release SHA /
browser / device.

**Steps**

1. Execute the MS3 workflow (load → edit path → sectors → apply → 3D review →
   export), timed.
2. Open the **Configuration Diff** view: load the new snapshot and a previous one;
   confirm the field-by-field diff classifies added / changed / removed correctly.
3. Perform a **visualization review** of the resulting scene in 3D.
4. Complete **deployment preparation** (export the validated RunConfiguration ready
   for transfer).

**Pass criteria:**

- The full end-to-end workflow completes within the **target window**.
- The diff view correctly shows the changes between the two snapshots (FR-09).
- A valid, deployment-ready RunConfiguration is exported.
- No console error / WebGL context-loss during the session.

**Teardown:** stop the stack; attach screenshots of the diff and the 3D review,
and record the time + device/SHA.

## Status: Passed