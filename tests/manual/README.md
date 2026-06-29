# Manual Test Protocols

Manual testing is a **deliberate tier**.
It owns the things automation cannot honestly assert: WebGL rendering correctness
(no reliable pixel testing), touch ergonomics on a real tablet, cross-browser
look-and-feel, etc.

## When a check belongs here (and not in unit/e2e)

| Put it here if… | 
|---|---|
| It judges a *rendered picture* (cone tilt, camera framing, shadows) | 
| It needs a *human hand* on a touch screen (NFR-4) | 
| It compares *feel* across Safari / Chrome / tablet (NFR-9) | 
| It measures *perceived* smoothness / onboarding (NFR-2 feel, NFR-5) |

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
| [`track-editor-test-doc.md`](../../test/track-editor-test-doc.md) | Track editor (FR-03) | ✅ written |
| `parameter-editor-test-doc.md` | Parameter tuning + apply (FR-02, MS1 acceptance) | ✅ written |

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