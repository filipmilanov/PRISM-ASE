# Frontend Unit Tests

[Vitest](https://vitest.dev/) unit tests for the PRISM frontend. These files
live here, in the repo-root `tests/` tree, mirroring the application's panels —
but the runner and the code under test live in the `frontend/` package, so the
suite is **run from `frontend/`** (see `frontend/vitest.config.ts`).

## Running

```bash
cd frontend
npm test              # run the suite once
npm run test:watch    # re-run on change while developing
npm run test:coverage # run once and write a coverage report to tests/coverage/
```

Pass a path filter after `--` to run a subset (Vitest matches it as a substring
of the file path):

```bash
npm test -- cone-map                    # run one subfolder
npm test -- cone-map/editorReducer      # run one file
```

> Native tooling (npm install, Vitest) is expected to run on Linux/WSL — the
> lockfile pins a Linux-only Rolldown binding. Use the repo's pinned Node (22)
> there.

Tests default to the fast Node environment; component tests (`*.test.tsx`) opt
into a jsdom DOM per file with a `// @vitest-environment jsdom` pragma at the top.

## What the tests cover

The suite targets **pure logic and a few self-contained components** — the parts
that can be asserted deterministically without a GPU or a live Zenoh router.

| Area                     | What it verifies                                                                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `architecture/`          | Executable NFR guards: the frontend never takes a direct ROS 2 runtime dependency (NFR-8) and stays single-car (NFR-7).                                                                      |
| `shared/`                | Protocol-contract drift against the real `ros2-dv-stack/contracts/protocol.json` artifact, key-expression resolution, track fingerprinting.                                                  |
| `connection/`            | Zenoh router URL resolution (default, query string, precedence) and the Rerun epoch override.                                                                                                |
| `telemetry-view/`        | ROS message normalization (odometry, control command, extra-info, controller probe, wheel states, time stamps), Rerun entity paths / segment naming, and the scene-state reducer.            |
| `three-d-visualization/` | 3D geometry and math (ENU↔three.js coords, track borders & cross-sections, cone borders, camera fit, checkerboard, segments), undo/redo history, and `localStorage` view/editor persistence. |
| `cone-map/`              | Track-editor domain logic: the cone editor reducer (add/move/remove, undo/redo), track validation rules, FSDS import/export, and cone model lookups.                                         |
| `parameter-editor/`      | Parameter catalog integrity, parameter validation (type, inclusive/exclusive/cross-parameter bounds), and the `AgeLabel` relative-time component.                                            |
| `config-diff/`           | Config parsing, current-config assembly, and diff/summary computation.                                                                                                                       |
| `hooks/`                 | The `useThrottledState` hook's leading/trailing update behavior.                                                                                                                             |
| `language-selector/`     | The EN/DE `LanguageSelector` component switches the i18next language and reflects the active choice.                                                                                         |

## What is intentionally _not_ unit-tested here

WebGL rendering correctness, touch ergonomics, cross-browser feel, and live
Zenoh/ROS I/O (transport, contexts, session-bound hooks) are covered by the
[manual protocols](../manual/README.md) and the e2e/integration tiers, not by
these unit tests. Coverage is scoped to application source under `frontend/src/`;
generated code, workers, theme, and i18n bundles are excluded (see
`frontend/vitest.config.ts`).
