# PRISM Frontend

React-based web application for PRISM configuration management system.

## Technology Stack

- **Framework**: React 19 + TypeScript 6
- **UI Library**: Material-UI 9
- **Build Tool**: Vite 8
- **Theme**: Dark mode with orange accent (#FF6F00)
- **Target**: 10" tablet (1024×768px)

## Getting Started

### Prerequisites

- Node.js 20.19+ (see `.nvmrc`)
- npm 10+

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

The app will be available at **http://localhost:5173**

### Build

```bash
npm run build
```

### Lint & Format

```bash
npm run lint
npm run format
npm run format:write
```

## Testing

Unit tests run with [Vitest](https://vitest.dev/). The runner lives in this
`frontend/` package (it needs the app's dependencies and the code under test),
but the test files themselves live in the repo-root `tests/frontend/` tree,
mirroring the application's panels. Run all commands from `frontend/`:

```bash
npm test              # run the suite once
npm run test:watch    # re-run on change while developing
npm run test:coverage # run once and write a coverage report to ../tests/coverage/
```

> Native tooling (npm install, Vitest) is expected to run on Linux/WSL — the
> lockfile pins a Linux-only Rolldown binding. Use the repo's pinned Node (22)
> there.

### What the tests cover

The suite targets **pure logic and a few self-contained components** — the parts
that can be asserted deterministically without a GPU or a live Zenoh router.
Tests default to the fast Node environment; component tests opt into jsdom per
file with a `// @vitest-environment jsdom` pragma.

| Area (`tests/frontend/…`) | What it verifies                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `architecture/`           | Executable NFR guards: the frontend never takes a direct ROS 2 runtime dependency (NFR-8) and stays single-car (NFR-7).                                                                      |
| `shared/`                 | Protocol-contract drift against the real `ros2-dv-stack/contracts/protocol.json` artifact, key-expression resolution, track fingerprinting.                                                  |
| `connection/`             | Zenoh router URL resolution (default, query string, precedence) and the Rerun epoch override.                                                                                                |
| `telemetry-view/`         | ROS message normalization (odometry, control command, extra-info, controller probe, wheel states, time stamps), Rerun entity paths / segment naming, and the scene-state reducer.            |
| `three-d-visualization/`  | 3D geometry and math (ENU↔three.js coords, track borders & cross-sections, cone borders, camera fit, checkerboard, segments), undo/redo history, and `localStorage` view/editor persistence. |
| `cone-map/`               | Track-editor domain logic: the cone editor reducer (add/move/remove, undo/redo), track validation rules, FSDS import/export, and cone model lookups.                                         |
| `parameter-editor/`       | Parameter catalog integrity, parameter validation (type, inclusive/exclusive/cross-parameter bounds), and the `AgeLabel` relative-time component.                                            |
| `config-diff/`            | Config parsing, current-config assembly, and diff/summary computation.                                                                                                                       |
| `hooks/`                  | The `useThrottledState` hook's leading/trailing update behavior.                                                                                                                             |
| `language-selector/`      | The EN/DE `LanguageSelector` component switches the i18next language and reflects the active choice.                                                                                         |

### What is intentionally _not_ unit-tested here

WebGL rendering correctness, touch ergonomics, cross-browser feel, and live
Zenoh/ROS I/O (transport, contexts, session-bound hooks) are covered by the
[manual protocols](../tests/manual/README.md) and the e2e/integration tiers, not
by these unit tests. Coverage is scoped to application source under `src/`;
generated code, workers, theme, and i18n bundles are excluded (see
`vitest.config.ts`).

## Architecture

The frontend uses a layered React context architecture:

```
ZenohSessionProvider                  # WebSocket connection lifecycle
  └─ ParameterStateProvider           # Parameter get/set/describe state
       └─ SimControlStateProvider      # Pause/resume/load-track state
            └─ RecordingGuardProvider  # Navigation guard during recording
                 └─ BrowserRouter
                      └─ Shell (sidebar + route content)
```

Data flows from the Zenoh router (WebSocket at `ws://localhost:10000`) through the `zenoh/` layer (connection, CDR deserialization, protocol) and `lib/` services (adapter client, parameter catalog) into React contexts, which drive the UI components.

## Pages / Routes

| Route         | Component                         | Description                                 |
| ------------- | --------------------------------- | ------------------------------------------- |
| `/home`       | `HomePage`                        | Dashboard / landing page                    |
| `/zenoh`      | `ZenohBrowserConnectionPrototype` | Connection management and sim control       |
| `/parameters` | `ParameterTuningPage`             | View and edit autonomous driving parameters |
| `/topics`     | `RosTopicsView`                   | Live ROS topic browser                      |
| `/telemetry`  | `TelemetryView`                   | 3D telemetry visualization via Rerun        |

The sidebar provides navigation between all five pages. `/telemetry` and `/topics` preserve component state across tab switches via conditional rendering.

## Key Dependencies

| Package                                                | Purpose                           |
| ------------------------------------------------------ | --------------------------------- |
| `@eclipse-zenoh/zenoh-ts`                              | Zenoh WebSocket client            |
| `@rerun-io/web-viewer`                                 | 3D telemetry visualization        |
| `@foxglove/rosmsg` / `@foxglove/rosmsg2-serialization` | ROS 2 CDR message deserialization |
| `@mui/material` + `@mui/icons-material`                | UI component library              |
| `react-router-dom`                                     | Client-side routing               |
| `i18next` / `react-i18next`                            | Internationalization              |

## Internationalization

The app supports English and German via `i18next`. Translation files live in `src/i18n/locales/`. The language selector is available in the top app bar.

## Project Structure

```
src/
├── pages/                        # Route-level page components
│   ├── HomePage.tsx
│   └── ParameterTuningPage.tsx
├── components/                   # UI components
│   ├── ErrorBoundary.tsx
│   ├── ZenohBrowserConnectionPrototype.tsx
│   ├── connection/               # ParameterPanel, SimControlPanel
│   ├── ros-topics/               # RosTopicsView, TopicList, TopicValueCard
│   ├── telemetry-view/           # TelemetryView, LayoutHelp, domain/, rerun/
│   ├── shared/                   # ConnectionStatusBadge
│   ├── language-selector/        # LanguageSelector
│   ├── alert/                    # Toast
│   └── loader/                   # Loader
├── context/                      # React context providers
│   ├── ZenohSessionContext.tsx
│   ├── ParameterStateContext.tsx
│   ├── SimControlStateContext.tsx
│   ├── RecordingGuardContext.tsx
│   └── useZenohSession.ts
├── zenoh/                        # Zenoh protocol layer
│   ├── browserContract.ts        # Protocol contract loading
│   ├── config.ts                 # Router URL and query-string configuration
│   ├── cdr.ts                    # CDR deserialization
│   ├── liveStream.ts             # Topic subscription
│   ├── protocol.ts               # Message type definitions
│   ├── types.ts                  # Zenoh type definitions
│   └── normalize.ts              # Key expression utilities
├── lib/                          # Service layer
│   ├── adapter-client.ts         # Adapter parameter services
│   ├── cdr.ts                    # CDR reader factory
│   ├── contractKeyExprs.ts       # Key expression extraction
│   ├── parameterCatalog.ts       # Parameter definitions
│   ├── parameterService.ts       # Parameter subscription logic
│   ├── simControl.ts             # Simulation control commands
│   └── zenoh-client.ts           # Zenoh client facade
├── i18n/                         # Internationalization
│   ├── index.ts
│   └── locales/                  # en.json, de.json
├── generated/                    # Generated type schemas
│   └── schemas.ts
├── hooks/                        # Custom hooks
│   └── useZenohConnection.ts
├── theme.ts                      # MUI theme configuration
└── main.tsx                      # App entry point + Shell component
```

## Environment Variables

Create a `.env.local` file for local configuration:

```bash
# Zenoh router WebSocket URL (default: ws://localhost:10000)
VITE_ZENOH_ROUTER_URL=ws://localhost:10000

# OPFS directory name for .rrd recording storage (default: rerun-recordings)
# VITE_PRISM_RECORDINGS_DIR=rerun-recordings
```

## Design System

This project follows the PRISM UI Design System:

- **Dark theme** with racing-inspired aesthetics
- **Orange accent** (#FF6F00) for high energy and contrast
- **Material-UI** components for consistency
- **8px border radius** for cards
- **24px content padding**, 16px gaps
- **44×44px minimum tap targets** for tablet use

See [UI Design System](https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/UI-Design-System-&-Mockups) for full specifications.

## Integration with the Full Stack

To test with the full PRISM stack (simulator + ROS2 DV stack + frontend):

1. Start the demo stack:

   ```bash
   cd ..
   ./run-prism-demo.sh
   ```

   For visual (X11) output, use:

   ```bash
   ./run-prism-demo.sh --visual-output
   ```

   This starts the FSDS simulator, ROS2 DV stack (zenoh-remote-api + dv-path-follower),
   and the frontend dev server at http://localhost:5173.

2. Alternatively, run the simulator stack separately and the frontend manually:

   ```bash
   # Start simulator + DV stack
   cd ../simulator
   ./run-fsds.sh up
   cd ../ros2-dv-stack
   docker compose up -d

   # Start frontend
   cd ../frontend
   export VITE_ZENOH_ROUTER_URL=ws://localhost:10000
   npm run dev
   ```

   `VITE_ZENOH_ROUTER_URL` defaults to `ws://localhost:10000`, so you can skip setting
   it when running locally with default settings.
