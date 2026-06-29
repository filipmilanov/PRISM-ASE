# Manual Test Protocols

Manual testing is a **deliberate tier**, not a fallback for missing automation.
It owns the things automation cannot honestly assert: WebGL rendering correctness
(no reliable pixel testing), touch ergonomics on a real tablet, cross-browser
look-and-feel, and the "does this *feel* right" judgement that onboarding (NFR-5)
depends on. Everything that *can* be a fast deterministic check lives one tier
down in [`../frontend/`](../frontend/); this tier is for what's left.

## When a check belongs here (and not in unit/e2e)

| Put it here if… | Otherwise push it down to… |
|---|---|
| It judges a *rendered picture* (cone tilt, camera framing, shadows) | unit math (`three-d-visualization/`) + e2e canvas-contract |
| It needs a *human hand* on a touch screen (NFR-4) | — (no automation substitute) |
| It compares *feel* across Safari / Chrome / tablet (NFR-9) | the same e2e journey, run per-browser, for the non-visual parts |
| It measures *perceived* smoothness / onboarding (NFR-2 feel, NFR-5) | instrumented FPS probe for the number (see nfr roadmap) |

If a row could be made deterministic, file a ticket to move it down rather than
re-running it by hand forever.

## How to run a manual session

1. **Pin the build.** Note the commit SHA, browser + version, and GPU. A manual
   result without that context is not reproducible evidence.
2. **Open DevTools (F12).** An uncaught console error or a WebGL "context lost"
   **fails the row** even if the picture looks right — every protocol says this.
3. **Walk the table top-to-bottom**, marking Pass/Fail per row. A Fail is a defect:
   file an issue and link it in the row.
4. **Attach a screenshot** for every visual row.
5. **Sign off** using the footer block (tester · date/SHA · browser/GPU · rows
   passed · defects · screenshots y/n).

## Protocols

| Protocol | Feature / FR | Status |
|----------|--------------|--------|
| [`3d-visualization-test-doc.md`](3d-visualization-test-doc.md) | Embedded 3D visualization (FR-07) | ✅ written |
| [`../../test/track-editor-test-doc.md`](../../test/track-editor-test-doc.md) | Cone-map / track editor (FR-03) | ✅ written (legacy location) |
| `parameter-editor-test-doc.md` | Parameter tuning + apply (FR-02, MS1 acceptance) | ✅ written |
| `config-diff-test-doc.md` | Configuration diff view (FR-09) | ⬜ planned |
| `connection-sim-control-test-doc.md` | Zenoh connect + pause/reset/load-track (FR-01) | ⬜ planned |
| `telemetry-topics-test-doc.md` | Raw ROS topic inspector + telemetry HUD (FR-08) | ⬜ planned |

> The two **legacy/primary** protocols predate this tree;
> `track-editor-test-doc.md` still lives under `/test` — new protocols land here
> and link back. The `format mirrors` note in each doc keeps them consistent.

## Reusable protocol template

Copy this skeleton for a new `*-test-doc.md`:

```markdown
# <Feature> — UI Test Document

> **Scope:** <what this covers> (<FR-xx>). <what automation covers instead, with a
> link to the unit tests>. WebGL/visual rows are verified here; the underlying
> logic is automated under tests/frontend/<area>/.
>
> **Format mirrors** test/track-editor-test-doc.md. Attach a screenshot per visual
> row; open DevTools — a console error or "context lost" fails a row.

**Environment:** <how to launch the app + stack> · <browser, HW accel> · <target
device for NFR rows>.

## 1. <Group, e.g. Connection & Initial Render>

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.1 | … | … | … | |

## N. Non-Functional Spot-Checks (see ../nfr/NFR-Test-Strategy.md)

| # | NFR | Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| N.1 | NFR-4 | Operate every control via touch on the 10" tablet | All reachable, no mouse | |

***
**Sign-off:** Tester · Date / Commit SHA · Browser / GPU · Rows passed __ / __ ·
Defects filed (issue #) · Screenshots attached (y/n)
```

## Future direction

- **Reduce the manual surface every milestone.** As the e2e tier grows, migrate
  the *non-visual* assertions out of these tables (connection badge text, toast
  copy, disabled-state logic) and keep only the genuinely visual/tactile rows.
- **Screenshot baselines, eventually.** If a stable rendering environment becomes
  available, a screenshot-diff tool (Playwright `toHaveScreenshot`) could convert
  some §2/§3 visual rows into automated regression checks — but only with pinned
  GPU/driver, otherwise the flake cost outweighs the value. Until then, human eyes.
- **One protocol per panel.** Fill in the ⬜ planned rows above so every Must-Have
  panel has a sign-off sheet before its milestone review.
