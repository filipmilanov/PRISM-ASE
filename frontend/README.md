# PRISM Frontend

React-based web application for PRISM configuration management system.

## Quick Links

### Project Resources

- **Project Repository**: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07
- **Project Wiki**: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/home
- **Project Contract**: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/Project-Contract
- **UI Design System**: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/wikis/UI-Design-System-&-Mockups

### Work Items

- **FR-02**: Parameter Viewing & Editing Panel (28h)
- **FR-03**: Interactive Cone-Map Editor (45h)
- **FR-04**: Racing-Path & Velocity Editor (32h)
- **FR-05**: Sector Definition & Per-Sector Override (28h)
- **FR-06**: Configuration Snapshot Save/Load (20h)
- **FR-07**: Embedded 3D Visualization (40h - Should-Have)
- **FR-08**: Real-Time Telemetry Overlay (25h - Should-Have) - [Issue #104](https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/work_items/104)
- **FR-09**: Configuration Diff View (20h - Should-Have)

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

## Project Structure

```
src/
├── components/           # React components
│   ├── ZenohParameterControl.tsx    # FR-08 Zenoh prototype
│   ├── ParameterForm.tsx
│   └── ConnectionStatusBadge.tsx
├── hooks/               # Custom React hooks
│   └── useZenohConnection.ts
├── types/               # TypeScript type definitions
│   └── zenoh.ts
├── theme.ts            # MUI theme configuration
├── App.tsx             # Main app container
└── main.tsx            # App entry point
```

## Environment Variables

Create a `.env.local` file for local configuration:

```bash
# Zenoh router WebSocket URL
VITE_ZENOH_ROUTER_URL=ws://localhost:10000

# Add other environment variables as needed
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

## Current Features

### FR-08: Zenoh-TS Browser Connection ✅

Real Zenoh-TS integration for Pure Pursuit parameter control:

- ✅ Real WebSocket connection to Zenoh router using `@eclipse-zenoh/zenoh-ts`
- ✅ CDR serialization/deserialization for ROS2 messages
- ✅ Live parameter get/set/describe operations via `/prism/adapter/*` services
- ✅ Connection status monitoring with automatic lifecycle management
- ✅ Real-time validation against server-provided parameter constraints
- ✅ Material-UI dark theme interface with orange accents

See [ZENOH_PROTOTYPE.md](docs/ZENOH_PROTOTYPE.md) for implementation details.

## Upcoming Features

- FR-02: Parameter Viewing & Editing Panel
- FR-03: Interactive Cone-Map Editor
- FR-04: Racing-Path & Velocity Editor
- FR-05: Sector Definition & Per-Sector Override
- FR-06: Configuration Snapshot Save/Load
- FR-07: Embedded 3D Visualization
- FR-09: Configuration Diff View

## Integration with Integration Testbed

To test with the actual Zenoh stack:

1. Start integration testbed:

   ```bash
   cd ../integration-testbed
   ./run_stack.sh --target browser
   ```

   In order to start the Integration testbed from scratch, you can run the following command:

```bash
cd ../integration-testbed
cp .env.example .env
./run_stack.sh --target all
```

Be aware you can also set the PRISM_API_KEY in the .env file to enable secured mode in the testbed, but make sure to use the same key in the frontend configuration.

2. Configure router URL:

   ```bash
   export VITE_ZENOH_ROUTER_URL=ws://localhost:10000
   ```

   Note that VITE_ZENOH_ROUTER_URL defaults to `ws://localhost:10000`, so if you are running the testbed locally with default settings, you can skip setting it.

3. Run frontend:
   ```bash
   npm run dev
   ```

## Contributing

### Branch Naming

Follow project conventions:

```
feat/<scope>/<description>    # New features
fix/<scope>/<description>     # Bug fixes
chore/<scope>/<description>   # CI/CD, tooling
```

Scopes: `fr-01` to `fr-09`, `qa`, `devops`, `docs`, `adr`

### Commit Messages

Follow Conventional Commits:

```
type(scope): description

Relates to #<issue-number>
```

Example:

```
feat(fr-03): add cone drag and drop

Relates to #123
```

## CI/CD

The frontend is built and tested in GitLab CI:

- **Lint validation**: ESLint checks
- **Format validation**: Prettier checks
- **Build verification**: TypeScript + Vite build
- **Artifacts**: Build output saved for 1 week

See [.gitlab-ci.yml](../.gitlab-ci.yml) for pipeline configuration.

## License

Internal project for educational purposes.

## Team

- **Team**: 26ss-ase-pr-qse-07
- **Repository**: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07
