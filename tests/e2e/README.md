# End-to-End (E2E) Tests

E2E tests drive a **real browser** through the same steps a trackside operator
would follow, against the **full running stack** (frontend + Zenoh + adapter +
backend/sim). They are the highest-fidelity, slowest, and most brittle tier — so
we keep them few and focused on the critical user journeys, not on exhaustive
coverage (that belongs to [unit](../frontend/) and [integration](../integration/)).

## Critical journeys to cover

| ID | Journey | Primary FR / NFR |
|----|---------|------------------|
| E2E-1 | Connect to Zenoh, write a parameter, see the success confirmation, verify it reached ROS 2 | FR-02, NFR-1 |
| E2E-2 | Open the **3D Visualization** panel; track, cones, and car render; switch camera modes; HUD updates | FR-07, FR-08 |
| E2E-3 | Edit the cone map (move/add/delete + undo), export a snapshot | FR-03, FR-06 |
| E2E-4 | Optimize the raceline and apply it; confirmation toast appears | FR-04 |

E2E-1 already exists in Python as the MS1 acceptance evidence
(`test_set_velocity_via_frontend`, see wiki Test-Plan → Acceptance Tests). New
journeys are added here as the panels stabilise.

## WebGL caveat (E2E-2 specifically)

The 3D panel renders with WebGL via three.js / react-three-fiber. E2E **cannot
assert pixels** reliably across GPUs/headless drivers. So the 3D e2e test asserts
**observable contracts around the canvas**, not the picture:

- the `<canvas>` mounts and has non-zero size,
- HUD/overlay **text** appears and updates (speed, lap counter, telemetry labels),
- camera-mode controls exist and respond (menu opens, options selectable),
- **no uncaught console errors / no WebGL context-lost** during the session.

True visual correctness stays in the
[manual test protocol](../../26ss-ase-pr-qse-07.wiki/Test-Plan/) (screenshots),
and pure visual math (coordinate transforms, segment geometry) is already covered
by [frontend unit tests](../frontend/three-d-visualization/).

## Tooling

Two viable runners; pick one per the team's preference:

- **`@playwright/test` (TypeScript)** — natural fit for this TS frontend; the
  skeleton in this folder uses it.
- **`pytest-playwright` (Python)** — matches the existing MS1 e2e (`e2e.py`) and
  lets one harness drive both browser steps and in-container `ros2` assertions.

Run the stack the same way the demo does (`./run-prism-demo.sh` /
`ros2-dv-stack/`), then point the test at the served URL
(`http://localhost:8080/?zenoh=ws://127.0.0.1:10000`, or the Vite dev server on
`:5173`).

## Running (target state, Playwright/TS)

```bash
cd tests/e2e
npm install
npx playwright install chromium
npx playwright test
```
