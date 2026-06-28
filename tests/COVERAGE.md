# Frontend Coverage — How to Read It

Generated with `cd frontend && npm run test:coverage` (v8 provider; HTML report
written to `tests/coverage/`, which is git-ignored).

## Headline number is intentionally low — here's why

```
All files   Statements 13.4%   Branches 12.6%   Functions 12.1%   Lines 13.2%
       (195 tests across 22 files; src/lib 38.9%, src/zenoh 53.6%, cone-map 88.3%)
```

The denominator is the **entire** `src/` tree (~5000 statements), but most of it
is **not unit-testable by construction**:

- **55 React `.tsx` components** — rendering/interaction (WebGL scenes, HUDs,
  MUI forms). Verified by [manual protocols](manual/) and [e2e](e2e/), not units.
- **Streaming / WebGL / CDR glue** — `zenoh-client`, `useZenoh*` hooks,
  `three.js` scene files, the rerun WASM encoder. These need a live transport or
  a GPU; they belong to [integration](integration/) and manual tiers.

So 13% overall is the expected shape for a visualization app: a thin unit-testable
core under a large rendering/IO surface. The number to watch is **coverage of the
modules we deliberately target**, below.

## Coverage of the unit-testable core (the meaningful view)

Lines = line coverage of the module. **Bold** = added/raised in the latest pass.

| Module | Lines | Notes |
|--------|------:|-------|
| `components/cone-map/editorReducer.ts` | **100%** | full undo/redo + command matrix (FR-03) |
| `lib/configDiff.ts` | **100%** | parse/normalize/diff/summarize (FR-09) — *new* |
| `components/cone-map/trackValidation.ts` | **100%** | overlap, self-intersection, boundary crossing, FS cone-colour rules (FR-03) — *new* |
| `lib/trackFingerprint.ts` | **100%** | determinism / quantization / order sensitivity |
| `components/three-d-visualization/trackSegments.ts` | **99%** | naming, lookup **+ split-boundary geometry & distance helpers** (FR-05/07) |
| `zenoh/normalize.ts` | **96%** | odom/control/extra-info **+ controllerProbe/wheelStates** + stamp helpers (FR-08) |
| `components/cone-map/trackStorage.ts` | **93%** | FSDS import/export round-trip + session persistence (FR-03) — *new* |
| `components/parameter-editor/AgeLabel.tsx` | 92% | relative-time formatting (jsdom) |
| `hooks/useThrottledState.ts` | **93%** | 30 fps batching / latest-wins / cleanup (FR-08) — *new* |
| `components/telemetry-view/domain/sceneState.ts` | **~100%** | **all 8 event arms** + dedup + snapshot isolation (FR-08) |
| `lib/segmentOverrideService.ts` | 71% | validate/serialize/parse round-trip (FR-05); rest is Zenoh RPC |
| `lib/parameterService.ts` → `validateParam` | n/a (fn-level full) | type/range/cross-param (FR-02); file % low because the RPC half is untested by design |
| `lib/contractKeyExprs.ts` | full (fn) | resolver tested against the **real** contract — see `shared/protocolContract.test.ts` |

(Files such as `coords.ts`, `zenoh/config.ts`, `ConeModels.ts`,
`parameterCatalog.ts`, rerun `segmentNaming`/`entityPaths` are also covered by
their dedicated tests.)

## What would move the meaningful number next

1. **More component tests** — `ParamCard` validation display, the 3D mode toggle,
   error/disabled states. Each lifts the `.tsx` files off 0%.
2. **`lib/cdr.ts` reader/writer caching** — pure, currently mostly untested.
3. **`racelineOptimizerService` request/response shaping** — the non-RPC halves.

## Is the coverage *meaningful*? (don't trust the number alone)

Coverage proves a line *ran*, not that a test would *fail if it broke*. We verify
the latter directly — see **[VERIFYING-TEST-QUALITY.md](VERIFYING-TEST-QUALITY.md)**,
which includes a reproducible mutation check: deliberately breaking a comparison in
`trackSegments` and a normalization in `configDiff` each turns the suite red.

## What overall % will *not* reach 80%, and that's fine

Chasing a global percentage would mean rendering every WebGL component in jsdom
(where it can't actually draw) just to execute lines. That's low-value. The
WebGL/streaming surface is better served by the manual + e2e + integration tiers
already documented in this tree. Track **per-module** coverage of logic, plus
**journey coverage** in e2e/manual — not a single global number.
