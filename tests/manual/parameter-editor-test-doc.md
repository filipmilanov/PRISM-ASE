# Parameter Editor — UI Test Document

> **Scope:** Manual UI coverage for the Parameter Tuning page (FR-02): connection
> gating, the schema-generated form, client-side validation, the apply/confirm
> round-trip, live parameter-event updates, and export/import. This protocol is
> the manual counterpart of the **MS1 acceptance test** (wiki
> Test-Plan/Acceptance-Tests.md). The validation *logic* is automated under
> [`tests/frontend/parameter-editor`](../frontend/parameter-editor/) (catalog
> integrity, `validateParam` type/range/cross-param) and the contract resolution
> under [`shared/protocolContract.test.ts`](../frontend/shared/protocolContract.test.ts);
> this sheet verifies the *assembled UX* against a live backend.
>
> **Format mirrors** [`../../test/track-editor-test-doc.md`](../../test/track-editor-test-doc.md).
> Open DevTools (F12) — a console error fails a row even if it looks correct.

**Environment:** frontend `npm run dev` (or deployed build) · full stack via
`./run-prism-demo.sh` (adapter advertising `get_parameters` / `set_parameters` /
`parameter_events`) · Chromium · target 10" tablet for the NFR rows.

***

## 1. Connection Gating

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 1.1 | Zenoh router stopped | Open the Parameter Tuning page | Clear "not connected" state; form is read-only / Apply unavailable; no console error | |
| 1.2 | Router started, adapter up | Wait for connection | Status badge → **Connected**; the form populates with backend values within ~2 s | |
| 1.3 | Backend omits an optional service | Connect to a minimal backend | App still loads; only the unsupported capability is hidden, no crash | |

## 2. Schema-Generated Form

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 2.1 | Connected | Observe the form | All catalog parameters render, grouped (Pure Pursuit / Longitudinal Control) | |
| 2.2 | Connected | Inspect labels & units | Labels match the catalog (e.g. "Target speed, m/s"); units shown where defined | |
| 2.3 | A `bool` parameter (`enable_path_smoothing`) | Observe its control | Rendered as a toggle/checkbox, not a number field | |
| 2.4 | An `int` parameter (`path_filter_moving_ave_num`) | Observe its control | Integer input; rejects fractional entry | |
| 2.5 | Each field | Read the per-field age/updated indicator | Reflects when that value last changed (live, not static) | |

## 3. Client-Side Validation (mirrors `validateParam`)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 3.1 | `target_speed_mps` (min 0) | Enter `-1` | Inline error "must be >= 0"; **Apply disabled** | |
| 3.2 | An exclusive-min param (`prediction_ds`, > 0) | Enter `0` | Inline error "must be > 0"; Apply disabled | |
| 3.3 | `int` param | Enter `2.5` | Inline error "must be an integer" | |
| 3.4 | `min_lookahead_distance` vs `max_lookahead_distance` (cross-param) | Set min above the current max | Cross-parameter validation flags it (min must be ≤ max) | |
| 3.5 | A field corrected back into range | Fix the value | Error clears; Apply re-enables | |

## 4. Apply / Confirm Round-Trip (MS1 acceptance core)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 4.1 | Connected, valid edit to `target_speed_mps` = `5.5` | Click **Apply** | Success alert appears in the UI | |
| 4.2 | After 4.1 | Verify on the backend: `ros2 param get /dv_path_follower target_speed_mps` (in-container) | Reads `5.5` (the MS1 pass criterion) | |
| 4.3 | Out-of-range value somehow submitted | Force an out-of-range write | Adapter rejects it; UI shows failure; backend value unchanged (NFR-6/NFR-10) | |
| 4.4 | Multiple edits pending | Apply several at once | All applied; per-parameter success/failure reported | |

## 5. Live Parameter Events

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 5.1 | Two browsers / a CLI changing a param | Change a value from outside this UI | The form reflects the new value live (via `parameter_events`), without a manual refresh | |
| 5.2 | Stale value present | External change arrives | The field's "updated" indicator refreshes to the new timestamp | |

## 6. Export / Import & Config Diff (FR-09 hand-off)

| # | Preconditions | User Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 6.1 | Edited config | **Export** | A JSON file downloads with `{ version, timestamp, parameters }` | |
| 6.2 | Exported file | Open the Config Diff view and load the file | Field-by-field diff vs. current; counts for changed/only-A/only-B/same | |
| 6.3 | Numerically-equal-but-differently-typed values (`3` vs `"3.0"`) | Diff them | Reported as **same** (matches `configDiff` normalization) | |

## 7. Non-Functional Spot-Checks (see [nfr](../nfr/NFR-Test-Strategy.md))

| # | NFR | Action | Expected Result | Pass/Fail |
|---|---|---|---|---|
| 7.1 | NFR-1 | Time **Apply** → success confirmation on local WiFi | < 3 s | |
| 7.2 | NFR-3 | Time **Export** with a full parameter set | < 5 s | |
| 7.3 | NFR-4 | Edit a value, fix a validation error, and Apply entirely via touch on the tablet | All reachable without mouse/keyboard | |
| 7.4 | NFR-9 | Repeat §2–§4 on Safari and the Ubuntu field-laptop browser | Core journey works on both | |

***

**Sign-off:** Tester · Date / Commit SHA · Browser / GPU · Rows passed __ / __ ·
Defects filed (issue #) · Screenshots attached (y/n)
