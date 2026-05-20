# Telemetry View Feature

This directory contains all code related to the telemetry visualization feature using Rerun.

## Structure

```
components/telemetry-view/
├── TelemetryView.tsx          # Main telemetry page component
├── ConnectionStatus.tsx       # Zenoh and Rerun connection status display
├── TelemetryCards.tsx         # Telemetry data cards (speed, yaw, position, etc.)
├── TopicFreshness.tsx         # ROS topic freshness indicators
├── UrlConfig.tsx              # Runtime configuration display
├── domain/                    # Domain models and state management
│   ├── sceneEvents.ts         # Event types for scene updates
│   └── sceneState.ts          # Immutable state management
└── rerun/                     # Rerun visualization integration
    ├── RerunPanel.tsx         # React wrapper for Rerun web viewer
    ├── RerunSink.ts           # Visualization sink interface
    ├── RerunEncoder.ts        # Telemetry data encoding for Rerun
    ├── entityPaths.ts         # Rerun entity path constants
    ├── timelines.ts           # Timeline constants
    └── wasm/                  # WASM encoder modules
```

## Features

- **Telemetry-only visualization** - Time series plots for car telemetry (speed, yaw, position, etc.)
- **Live data streaming** - Real-time data via Zenoh middleware
- **Rerun integration** - Uses Rerun web viewer for visualization
- **State preservation** - View state is preserved when switching tabs
- **No 3D visualization** - 3D world view is intentionally disabled (will be implemented separately)

## Dependencies

- **Zenoh** (`/src/zenoh/`) - Middleware for ROS topic communication
- **Rerun** (`@rerun-io/web-viewer`) - Visualization framework
- **Blueprint** (`/public/blueprints/`) - Rerun layout configuration

## Usage

The TelemetryView is automatically mounted in the app shell and shown/hidden based on route:

- Route: `/telemetry`
- Always mounted to preserve state between tab switches
- Hidden with CSS when not active

## Related Files

- `/public/blueprints/build_layout.py` - Python script to generate Rerun blueprint
- `/public/blueprints/layout.rbl` - Binary blueprint file (telemetry views only)
- `/src/zenoh/` - Shared Zenoh client code

Files and their purpose:

1. prism_rerun_wasm_encoder_bg.wasm (3.1 MB)
   - ✅ Required - The actual WebAssembly binary
   - Contains the Rerun encoder compiled to WASM
   - Used at runtime to encode telemetry data
2. prism_rerun_wasm_encoder.js (11 KB)
   - ✅ Required - JavaScript glue code
   - Loads and initializes the WASM module
   - Provides JavaScript bindings for the WASM functions
3. prism_rerun_wasm_encoder.d.ts (2.3 KB)
   - ✅ Required - TypeScript declarations
   - Provides type definitions for RerunWasmEncoder class
   - Without this: TypeScript compilation fails with "implicitly has 'any' type"
4. prism_rerun_wasm_encoder_bg.wasm.d.ts (1 KB)
   - ✅ Required - Low-level WASM type declarations
   - TypeScript declarations for the raw WASM exports
   - Provides type safety for WASM memory and functions
