# Frontend Integration Tests

Automated browser-based integration tests using Playwright.

## Prerequisites

Before running tests, ensure the integration testbed is running:

```bash
cd ../integration-testbed
./run_stack.sh --target testbed
```

This starts:
- zenohd router on `ws://localhost:10000`
- adapter-node with parameter services
- mock-stack with ROS2 nodes

## Running Tests

### Run all tests (headless)

```bash
npm test
```

### Run tests in UI mode (interactive)

```bash
npm run test:ui
```

### Run tests in debug mode

```bash
npm run test:debug
```

### Run specific test file

```bash
npx playwright test service-call.spec.ts
```

### Run tests with headed browser

```bash
npx playwright test --headed
```

## Test Coverage

### `service-call.spec.ts`

End-to-end service call verification:

1. **Connection Test**
   - Verifies browser can connect to zenohd via WebSocket
   - Checks connection status UI updates
   - Validates console logs show successful connection

2. **Get Parameter Test**
   - Clicks Refresh button to fetch current velocity parameter
   - Verifies service call logs in console
   - Checks UI displays current value

3. **Set Parameter Test**
   - Enters new velocity value (2.5 m/s)
   - Clicks Apply button
   - Verifies service call logs show request → response
   - Checks UI shows success message
   - Validates current value updated

4. **Out-of-Range Rejection Test**
   - Attempts to set velocity above max (10.0 m/s)
   - Verifies UI shows error message
   - Confirms value was not changed

5. **Connection Recovery Test**
   - Verifies connection stays stable
   - Checks for any reconnection attempts

6. **CarState Subscription Test**
   - Clicks Start Subscription button
   - Waits for messages to arrive
   - Verifies message count increases
   - Checks console logs for subscription activity

## Console Log Verification

Tests verify the following console log patterns:

### Connection Logs
```
[zenoh] Connecting to ws://localhost:10000
[zenoh] Connected successfully
```

### Service Call Logs
```
[adapter-client] getVelocity() → velocity_desired
[zenoh-service] → REQUEST to 42/prism/adapter/get_parameters/...
  Sequence: 1
  Payload size: X bytes
  Timeout: 10000ms
[zenoh-service] Waiting for reply from 42/prism/adapter/get_parameters/...
[zenoh-service] ← RESPONSE from 42/prism/adapter/get_parameters/...
  Payload size: Y bytes
  Round-trip complete
[adapter-client] getVelocity result: 2.5 m/s
```

```
[adapter-client] setVelocity(2.5) → velocity_desired
[zenoh-service] → REQUEST to 42/prism/adapter/set_parameters/...
[zenoh-service] ← RESPONSE from 42/prism/adapter/set_parameters/...
[adapter-client] setVelocity result: successful=true, reason="none"
```

### Subscription Logs
```
[pubsub-test] Subscribing to 42/carstate/**
[pubsub-test] Subscription active
```

## Test Architecture

```
┌──────────────────────────────────────┐
│         Playwright Test              │
│    (Chromium Browser Automation)     │
└──────────────┬───────────────────────┘
               │
               │ WebSocket
               ▼
┌──────────────────────────────────────┐
│         Frontend (Vite Dev)          │
│    - ParameterForm component         │
│    - PubSubTest component            │
│    - AdapterClient                   │
│    - ZenohQueryTransport             │
└──────────────┬───────────────────────┘
               │
               │ ws://localhost:10000
               ▼
┌──────────────────────────────────────┐
│      Integration Testbed             │
│    - zenohd router                   │
│    - adapter-node                    │
│    - mock-stack                      │
└──────────────────────────────────────┘
```

## Troubleshooting

### Test times out waiting for connection

**Problem:** `expect(page.getByText('Connected')).toBeVisible()` times out

**Solution:**
- Check integration testbed is running: `docker compose ps`
- Verify zenohd is accessible: `docker compose logs zenohd`
- Check no port conflicts on 10000

### No CarState messages received

**Problem:** Subscription test fails with message count = 0

**Solution:**
- Verify mock-stack is publishing: `docker compose logs mock-stack`
- Check /carstate topic: `docker compose exec zenoh-cli zenoh-cli subscribe 42/carstate/**`

### Service call logs not appearing

**Problem:** Console log assertions fail

**Solution:**
- Check browser console manually in headed mode: `npm test -- --headed`
- Verify log prefixes match code: `[adapter-client]`, `[zenoh-service]`

### Playwright browser not installed

**Problem:** `browserType.launch: Executable doesn't exist`

**Solution:**
```bash
npx playwright install chromium
```

## CI Integration

To run tests in CI:

```bash
# Ensure testbed is running
cd integration-testbed && ./run_stack.sh --target testbed &

# Wait for services to be ready
sleep 10

# Run tests
cd ../frontend && npm test
```

Environment variable `CI=true` enables:
- 2 retries on failure
- HTML reporter output
- No existing server reuse

## Performance

Typical test execution times:
- Connection test: ~5s
- Get parameter test: ~10s
- Set parameter test: ~15s
- Out-of-range test: ~8s
- CarState subscription test: ~15s

Total suite: ~1 minute

## Related Documentation

- [SERVICE_CALL_FLOW.md](../docs/SERVICE_CALL_FLOW.md) - End-to-end service call architecture
- [CDR_DESERIALIZATION.md](../docs/CDR_DESERIALIZATION.md) - CDR serialization details
- [ZENOH_PROTOTYPE.md](../docs/ZENOH_PROTOTYPE.md) - Zenoh connection architecture
