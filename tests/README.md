# PRISM Tests

Repo-root test tree, organised by test level. It mirrors the strategy in the wiki
[Test Plan](../26ss-ase-pr-qse-07.wiki/Test-Plan.md).

```
tests/
├── frontend/       Unit + component tests — one subfolder per UI panel / area
│   ├── config-diff/           config file parse + field-by-field diff (FR-09)
│   ├── connection/            zenoh router URL resolution, rerun epoch parsing
│   ├── cone-map/              editorReducer (undo/redo), cone tables, track validation, FSDS import/export
│   ├── hooks/                 useThrottledState (30 fps batching) via renderHook + fake timers
│   ├── language-selector/     LanguageSelector component (jsdom interaction)
│   ├── parameter-editor/      param validation, catalog integrity, AgeLabel (jsdom)
│   ├── telemetry-view/        normalisation, stamps, SceneState reducer, rerun naming/paths
│   ├── three-d-visualization/ ENU→three.js transforms, segmentation, segment overrides
│   ├── shared/                track fingerprint, contract keys, + real-contract drift guard
│   └── architecture/          NFR-8 boundary guard — no ROS 2 runtime dep in the frontend
├── integration/    Full-stack tests (frontend + Zenoh + adapter + ROS 2) — pytest + Docker
├── e2e/            Real-browser user-journey tests — Playwright
├── acceptance/     Milestone acceptance tests — cross-feature workflows per delivery gate (MS1–MS4)
├── backend/        Catalogue + run guide for the in-package ROS 2 tests (C++ / Python)
├── nfr/            Non-functional requirement test strategy + automation roadmap (markdown)
├── manual/         Manual UI test protocols (WebGL/visual coverage) + README guide + template
├── COVERAGE.md             How to read the coverage report (and why the global % is low)
├── VERIFYING-TEST-QUALITY.md   How to judge the tests are meaningful (mutation check, intent map)
└── coverage/       Generated HTML coverage report (git-ignored)
```

## Test pyramid (what goes where)

| Level | Owns | Speed | Status |
|-------|------|-------|--------|
| **Unit — frontend** (`frontend/`) | Deterministic UI logic in isolation — reducers, validation, coordinate math, normalisation, fingerprinting, geometry, persistence | ms | **Runnable now — 197 tests, 22 files** |
| **Component — frontend** (`frontend/`, jsdom) | Render + interaction of leaf components (AgeLabel, LanguageSelector) via testing-library | ms | **Runnable now** (opt-in jsdom per file) |
| **Unit — backend** (`backend/` → in-package) | Controller/geometry/override logic (GoogleTest), optimizer (pytest) | ms–s | **Existing in `ros2-dv-stack`**; catalogued here |
| **Integration** (`integration/`) | Components working together over Zenoh; write/read/validation paths | seconds | Skeleton — awaiting stack rewrite |
| **E2E — UI** (`e2e/`) | Critical journeys in a real browser against the live stack | tens of s | Skeleton |
| **E2E — system** (backend) | Full single-lap path following vs. FSDS (`launch_testing`) | minutes | **Existing in `dv_e2e_test`** |
| **NFR** (`nfr/`) | Latency, fps, usability, portability, reliability | varies | Strategy documented |
| **Manual** (`manual/`) | WebGL/visual correctness, touch, cross-browser | manual | Protocols written |
| **Acceptance** (`acceptance/`) | Milestone delivery gates — cross-feature user workflows (MS1–MS4) | per milestone | Documented (MS1 met) |

Rendering correctness of the WebGL 3D panel is **not** unit/e2e-asserted (no
reliable pixel testing); it is verified by the [manual protocols](manual/), while
the underlying *math* is unit-tested under `frontend/three-d-visualization/`.

## Coverage by component

| Component / FR | Where it's tested |
|----------------|-------------------|
| FR-02 Parameter validation | `frontend/parameter-editor/` + backend `dv_path_follower` controller tests |
| FR-03 Cone-map editor | `frontend/cone-map/` (reducer/undo-redo, track validation, FSDS import/export) + manual `parameter-editor`/`track-editor` docs |
| FR-09 Config diff | `frontend/config-diff/` (parse, normalize, diff, summary) |
| FR-04 Raceline editing/optimizer | `frontend/three-d-visualization/` (apply paths) + backend `dv_raceline_optimizer` |
| FR-05 Sector overrides | `frontend/three-d-visualization/segmentOverrideService` **and** backend `test_segment_overrides` (same contract, both ends) |
| FR-07 3D visualization | `frontend/three-d-visualization/` (transforms/segments) + `manual/3d-visualization-test-doc.md` + `e2e/` |
| FR-08 Telemetry overlay | `frontend/telemetry-view/` (normalisation, stamps) |
| Connection / Zenoh | `frontend/connection/` + `integration/` |
| Path following (system) | backend `dv_e2e_test` full-lap test |

## Running the frontend unit tests

Vitest is configured in [`frontend/vitest.config.ts`](../frontend/vitest.config.ts)
(it lives in the `frontend/` package, where the dependencies and code under test
are, but points at this `tests/frontend/` tree; tests import production code via
the `@/…` → `frontend/src` alias).

```bash
cd frontend
npm install            # first time, to pull in vitest + testing-library
npm test               # one-shot run  (vitest run)  -> 197 passing
npm run test:watch
npm run test:coverage  # v8 coverage -> tests/coverage/index.html (see ../COVERAGE.md)
```

To judge whether the tests are *meaningful* (not just green), see
[VERIFYING-TEST-QUALITY.md](VERIFYING-TEST-QUALITY.md) — it includes a reproducible
mutation check that breaks the source and watches the suite go red.

Pure-logic tests run in Vitest's `node` environment; component tests opt into a
DOM with a `// @vitest-environment jsdom` pragma on the first line. Both live
under `tests/frontend/`; the Vitest config and setup live in `frontend/`
(`vitest.config.ts`, `vitest.setup.ts`) because that is where the dependencies
are installed.

## Running the backend tests

See [`backend/README.md`](backend/README.md) — they run via `colcon test` inside
the ROS 2 container (no ROS 2 on the host dev machine).

Integration / E2E run instructions live in their own `README.md` files; both are
currently runnable-shaped **skeletons** pending the `ros2-dv-stack` rewrite noted
in the wiki Test Plan.
