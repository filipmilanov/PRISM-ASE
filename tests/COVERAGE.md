# Frontend Coverage — How to Read It

Generated with `cd frontend && npm run test:coverage` (v8 provider; HTML report
written to `tests/coverage/`, which is git-ignored).

## Headline number is intentionally low — here's why

```
All files   Statements 7.5%   Branches 6.2%   Functions 7.2%   Lines 7.5%
```

The denominator is the **entire** `src/` tree (~5000 statements), but most of it
is **not unit-testable by construction**:

- **55 React `.tsx` components** — rendering/interaction (WebGL scenes, HUDs,
  MUI forms). Verified by [manual protocols](manual/) and [e2e](e2e/), not units.
- **Streaming / WebGL / CDR glue** — `zenoh-client`, `useZenoh*` hooks,
  `three.js` scene files, the rerun WASM encoder. These need a live transport or
  a GPU; they belong to [integration](integration/) and manual tiers.

So 7.5% overall is the expected shape for a visualization app: a thin unit-testable
core under a large rendering/IO surface. The number to watch is **coverage of the
modules we deliberately target**, below.

## Coverage of the unit-testable core (the meaningful view)

| Module | Lines | Notes |
|--------|------:|-------|
| `components/cone-map/editorReducer.ts` | **100%** | full undo/redo + command matrix (FR-03) |
| `lib/trackFingerprint.ts` | **100%** | determinism / quantization / order sensitivity |
| `zenoh/normalize.ts` | **76%** | odom/control/extra-info + stamp helpers (FR-08) |
| `lib/segmentOverrideService.ts` | **71%** | validate/serialize/parse round-trip (FR-05); rest is Zenoh RPC |
| `components/telemetry-view/domain/sceneState.ts` | **67%** | reducer paths exercised; some event arms left |
| `components/parameter-editor/AgeLabel.tsx` | **92%** | relative-time formatting (jsdom) |
| `lib/parameterService.ts` → `validateParam` | n/a (fn-level full) | type/range/cross-param (FR-02); file % low because the RPC half is untested by design |
| `components/three-d-visualization/trackSegments.ts` | 30% | naming + segment lookup covered; split-boundary geometry not yet |

(Files such as `coords.ts`, `zenoh/config.ts`, `contractKeyExprs.ts`,
`ConeModels.ts`, `parameterCatalog.ts`, rerun `segmentNaming`/`entityPaths` are
also covered by their dedicated tests.)

## What would move the meaningful number next

1. **`trackSegments.ts` split-boundary geometry** (`canAddSplitBoundary`,
   distance helpers) — pure math, currently the biggest untested pure surface.
2. **More component tests** — `ParamCard` validation display, the 3D mode toggle,
   error/disabled states. Each lifts the `.tsx` files off 0%.
3. **`sceneState` remaining event arms** (controllerProbe, wheelStates, simClock).

## What overall % will *not* reach 80%, and that's fine

Chasing a global percentage would mean rendering every WebGL component in jsdom
(where it can't actually draw) just to execute lines. That's low-value. The
WebGL/streaming surface is better served by the manual + e2e + integration tiers
already documented in this tree. Track **per-module** coverage of logic, plus
**journey coverage** in e2e/manual — not a single global number.
