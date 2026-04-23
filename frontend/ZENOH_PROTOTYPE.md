# Zenoh-TS Browser Connection Prototype

**[MS1] FR-08 - Real-Time Telemetry Overlay**

This is a prototype implementation demonstrating browser-based Zenoh connection for controlling Pure Pursuit parameters.

## Features

- Schema-driven React form for `velocity_desired` parameter
- Connection status monitoring
- Parameter get/set/describe operations (simulated)
- Material-UI components for professional UI
- TypeScript types matching ROS2 parameter protocol

## Architecture

### Components

- `ParameterForm` - Main form for editing velocity parameter with validation
- `ConnectionStatusBadge` - Visual connection status indicator
- `useZenohConnection` - React hook for managing Zenoh session lifecycle

### Types

Based on integration-testbed protocol contract:

- `ParameterValue` - ROS2 parameter value types
- `GetParametersRequest/Response` - Service request/response types
- `SetParametersRequest/Response` - Parameter update types
- `DescribeParametersRequest/Response` - Parameter descriptor types

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Configuration

Set Zenoh router URL via environment variable:

```bash
VITE_ZENOH_ROUTER_URL=ws://your-router:10000 npm run dev
```

Default: `ws://localhost:10000`

## Current Status

This is a **prototype** demonstrating the architecture. The following are simulated:

- Zenoh session connection (shows "Connected" after 1s delay)
- Parameter service calls (returns mock responses)

## Next Steps

Full implementation will include:

1. Real Zenoh-TS WebSocket connection using `@eclipse-zenoh/zenoh-ts`
2. CDR serialization/deserialization for ROS2 messages
3. Actual parameter service calls to `/prism/adapter/*` endpoints
4. Authentication token handling
5. Real-time parameter updates
6. Error handling and reconnection logic

## Integration with integration-testbed

To test with the actual Zenoh stack:

1. Start integration-testbed: `cd integration-testbed && ./run_stack.sh --target browser`
2. Configure router URL: `VITE_ZENOH_ROUTER_URL=ws://localhost:10000`
3. Run frontend: `npm run dev`

## References

- Integration testbed: `/integration-testbed/viz-web/`
- Protocol contract: `/integration-testbed/contracts/protocol.json`
- Issue: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/work_items/125
