# Zenoh-TS Browser Connection

**[MS1] FR-08 - Real-Time Telemetry Overlay**

Real Zenoh-TS browser connection for controlling Pure Pursuit parameters.

## Features

- ✅ Real WebSocket connection to Zenoh router using `@eclipse-zenoh/zenoh-ts@1.8.0`
- ✅ CDR serialization/deserialization for ROS2 messages
- ✅ Actual parameter service calls to `/prism/adapter/*` endpoints
- ✅ Connection status monitoring with automatic retry (every 5s)
- ✅ Real-time parameter get/set/describe operations
- ✅ Material-UI components for professional UI
- ✅ TypeScript types matching ROS2 parameter protocol

## Architecture

### Components

- `ParameterForm` - Form for editing velocity parameter with real Zenoh calls
- `ConnectionStatusBadge` - Visual connection status indicator with retry logic
- `useZenohConnection` - React hook managing Zenoh session lifecycle with auto-reconnect
- `ErrorBoundary` - Catches and displays React errors gracefully

### Backend Services

- `AdapterClient` - High-level client for adapter parameter services
- `ZenohQueryTransport` - Zenoh query/reply protocol with CDR serialization
- `openSession` - WebSocket connection to Zenoh router

### CDR Serialization

Based on ROS2 DV Stack protocol contract:

- `ParameterValue` - ROS2 parameter value types
- `GetParametersRequest/Response` - Service request/response types
- `SetParametersRequest/Response` - Parameter update types
- `DescribeParametersRequest/Response` - Parameter descriptor types

## Development

```bash
npm install
npm run dev
```

Access at **http://localhost:5173**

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

## Technical Notes

### Protocol Contract Dependency

The frontend uses key expressions from `ros2-dv-stack/contracts/protocol.json`:

- **Service key expressions**: `frontend/src/lib/adapter-client.ts` (lines 14-19)
  - `get_parameters`, `set_parameters`, `describe_parameters`
- **Topic key expressions**: `frontend/src/components/PubSubTest.tsx` (line 20)
  - `carstate` subscription pattern

**Important**: If `protocol.json` is regenerated (e.g., after ROS2 message definition changes), the frontend key expressions must be updated manually to match.

### WASM Support

The `@eclipse-zenoh/zenoh-ts` library includes WebAssembly modules that require special handling:

- **Vite 8** with `vite-plugin-wasm` - Working ✅
- **Plugin**: `vite-plugin-wasm` handles WASM module loading
- **Version**: `@eclipse-zenoh/zenoh-ts@1.8.0` (1.9.0 has WASM init issues)
- **Excluded from pre-bundling**: Zenoh must load directly in browser context

### Connection Behavior

- **Initial connection**: 5-second timeout
- **Auto-retry**: Reconnects every 5 seconds on failure
- **Status updates**: Real-time connection state (connecting/connected/error)
- **Error display**: Shows specific error messages (timeout, WebSocket failure, etc.)

## Integration with the Full Stack

To test with the full PRISM stack:

1. Start the demo stack:

   ```bash
   cd ../..
   ./run-prism-demo.sh
   ```

2. The frontend dev server will start automatically at http://localhost:5173.

The UI will automatically connect when the Zenoh router becomes available.

## References

- Simulator / DV Stack: [`../../simulator/`](../../simulator/) and [`../../ros2-dv-stack/`](../../ros2-dv-stack/)
- Protocol contract: [`../../ros2-dv-stack/contracts/protocol.json`](../../ros2-dv-stack/contracts/protocol.json)
- Issue: https://reset.inso-world.com/repo/2026ss-ase-pr-group/26ss-ase-pr-qse-07/-/work_items/104
