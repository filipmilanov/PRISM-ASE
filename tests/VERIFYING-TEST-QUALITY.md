# How to tell these tests are *good* — without reading every file

You asked the hard question: coverage shows what *ran*, but how do you know the
tests are **meaningful** — that they'd actually fail if the code broke — short of
reading all 21 files? This page gives you four levers, cheapest first. None
requires reading the test bodies.

---

## Lever 1 — Mutation check (the strongest, ~30 s, reproducible)

The definitive test of a test is: **break the source, and see if a test goes red.**
A test that stays green while the code is wrong is worthless, regardless of
coverage. We did this for two representative modules; you can re-run them verbatim.

**Break the track-segment minimum-length guard:**

```bash
cd frontend
# flip the "loop too short → reject" guard to always-accept
sed -i 's/return false/return true \/* MUTANT *\//' \
    src/components/three-d-visualization/trackSegments.ts   # (the first one)
npx vitest run ../tests/frontend/three-d-visualization/trackSegments.test.ts
git checkout -- src/components/three-d-visualization/trackSegments.ts
```

Observed result: **1 failed** — *"refuses any split when the loop is too short"*.

**Break the config-diff numeric normalization** (so `3` and `"3.0"` stop comparing
equal):

```bash
cd frontend
sed -i "s/return String(num)/return String(value) \/* MUTANT *\//" src/lib/configDiff.ts
npx vitest run ../tests/frontend/config-diff/configDiff.test.ts
git checkout -- src/lib/configDiff.ts
```

Observed result: **1 failed** — *"classifies each row by status, treating 3 / "3" /
"3.0" as equal"*.

Both mutants were caught. That's direct evidence the assertions pin behaviour, not
just execute lines. To do this systematically, run a mutation-testing tool
([Stryker for JS/TS](https://stryker-mutator.io/)) — its **mutation score** is the
"are my tests meaningful?" metric, far more honest than line coverage. Adding
`stryker` is the recommended next step if you want a single trustworthy number.

> Try it on a module you *expect* to be weak (e.g. a `.tsx` at 0%) and watch the
> mutants survive — the contrast is the point.

---

## Lever 2 — Read the test *names*, not the bodies (~2 min)

The suite is written so the `it(...)` titles read as a behaviour spec. Skim them:

```bash
cd frontend && npx vitest run --reporter=verbose 2>/dev/null | grep -E "✓|×"
```

Good titles describe a **rule and its boundary** ("rejects the boundary values
themselves", "wraps out-of-range indices into the array", "treats 3 / '3' / '3.0'
as equal"). Vague titles ("works", "test 1") are the smell of coverage-chasing.
You can audit intent in one screen without opening a file.

A red flag to watch for: a test whose name promises a behaviour but whose only
assertion is `expect(x).toBeDefined()`. Grep for that anti-pattern:

```bash
grep -rn "toBeDefined()" ../tests/frontend | wc -l   # should be near-zero here
```

---

## Lever 3 — The intent map (what each file *locks down*)

Each file targets one module's real contract. If the mapping below matches the
behaviour you care about per FR, the suite is testing the right things.

| Test file | Locks down (behaviour) | Protects (source) | FR |
|-----------|------------------------|-------------------|----|
| `cone-map/editorReducer.test.ts` | add/move/remove, undo/redo, live-vs-manual precedence | `editorReducer.ts` | FR-03 |
| `cone-map/trackValidation.test.ts` | cone overlap, self-intersection, track↔cone-wall crossing, blue/yellow/orange placement rules | `trackValidation.ts` | FR-03 |
| `cone-map/trackStorage.test.ts` | FSDS↔Prism colour mapping, centerline loop-closing, session persistence, corrupt-data fallback | `trackStorage.ts` | FR-03 |
| `cone-map/coneModels.test.ts` | cone colour/label/footprint tables | `ConeModels.ts` | FR-03 |
| `config-diff/configDiff.test.ts` | file parse + error keys, numeric/bool normalization, diff status + ordering, summary | `configDiff.ts` | FR-09 |
| `parameter-editor/validateParam.test.ts` | type / inclusive+exclusive range / cross-parameter bounds | `parameterService.ts` | FR-02 |
| `parameter-editor/parameterCatalog.test.ts` | catalog integrity (unique names, group membership, bounds sanity) | `parameterCatalog.ts` | FR-02 |
| `parameter-editor/AgeLabel.test.tsx` | relative-time rendering | `AgeLabel.tsx` | FR-02 |
| `three-d-visualization/coords.test.ts` | ENU→three.js transforms, yaw | `coords.ts` | FR-07 |
| `three-d-visualization/trackSegments.test.ts` | segment naming, wrap-around lookup, **split-boundary validity + distance/closest/remove** | `trackSegments.ts` | FR-05/07 |
| `three-d-visualization/segmentOverrideService.test.ts` | override validate/serialize/parse round-trip | `segmentOverrideService.ts` | FR-05 |
| `telemetry-view/normalize.test.ts` | odom/control/extra-info/**probe/wheels** mapping, stamp math, malformed-input throws | `normalize.ts` | FR-08 |
| `telemetry-view/sceneState.test.ts` | all 8 event arms, stamp dedup, snapshot isolation | `sceneState.ts` | FR-08 |
| `telemetry-view/segmentNaming.test.ts`, `entityPaths.test.ts` | Rerun naming / entity-path construction | rerun `*` | FR-08 |
| `hooks/useThrottledState.test.ts` | 30 fps batching, latest-updater-wins, unmount cleanup | `useThrottledState.ts` | FR-08 |
| `connection/zenohConfig.test.ts` | router URL resolution, rerun epoch parsing | `zenoh/config.ts` | FR-01 |
| `shared/contractKeyExprs.test.ts` | required-vs-optional key-expr extraction, missing-key error | `contractKeyExprs.ts` | FR-01 |
| `shared/protocolContract.test.ts` | **the resolver run against the real shipped `protocol.json`** (drift guard) | contract + resolver | FR-01 |
| `shared/trackFingerprint.test.ts` | determinism, quantization, order sensitivity | `trackFingerprint.ts` | FR-03/07 |
| `language-selector/LanguageSelector.test.tsx` | language switch interaction | `LanguageSelector.tsx` | i18n |
| `architecture/no-ros2-dep.test.ts` | frontend declares no ROS 2 runtime dep; zenoh-ts is the only transport | `frontend/package.json` (boundary) | NFR-8 |

---

## Lever 4 — Principles we held to (so you can spot a violation)

When you *do* open a file, these are the rules it should obey. A test that breaks
one is the one to scrutinise:

1. **Assert behaviour, not implementation.** Tests call the public function and
   check its result/return, never reach into private state. (That's why the
   mutation check works.)
2. **Test the boundary, not just the happy path.** Every range test hits the
   value *on* the limit and *just past* it; every parser test has a malformed
   input. Off-by-one bugs are where they hide.
3. **Deterministic.** No clocks or randomness leak in — `useThrottledState` uses
   fake timers; `AgeLabel`/relative-time controls its `now`. No flake.
4. **One reason to fail.** Each `it` pins one rule, so a red test names the broken
   behaviour precisely (you saw this in the mutation output).
5. **Real contracts over mocks where possible.** `protocolContract.test.ts` runs
   against the actual `protocol.json`, so it catches drift a hand-written mock
   never would.

---

## What this suite deliberately does **not** prove

Honesty about the gaps is part of trusting the rest:

- **WebGL rendering correctness** — no pixel assertions; owned by the
  [manual protocols](manual/) and the [e2e canvas contract](e2e/).
- **Live transport / RPC plumbing** — `zenoh-client`, the `useZenoh*` hooks, the
  service-call halves of `*Service.ts`. Owned by [integration](integration/) (real
  stack) — currently runnable-shaped skeletons pending the stack rewrite.
- **Whole-journey UX** — owned by [e2e](e2e/).

So: trust the **per-module logic** here (verified by mutation, not just coverage),
and read the [tests/README](README.md) test-pyramid for what each *other* tier owns.
