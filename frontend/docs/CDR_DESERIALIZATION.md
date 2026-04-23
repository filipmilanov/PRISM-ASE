# ROS2 CDR Deserialization in Browser

**Related to:** #110 (CDR deserialization prototype spike), #111 (Research), #114 (Documentation)

## Overview

This document describes the CDR (Common Data Representation) deserialization approach for receiving ROS2 messages in the browser via Zenoh-TS.

## ROS2 CDR Encoding Requirements

### What is CDR?

CDR (Common Data Representation) is the serialization format used by DDS (Data Distribution Service), which is the middleware layer for ROS2. When ROS2 messages are transmitted over Zenoh, they are serialized using CDR encoding.

### CDR Specification

- **Standard:** OMG CDR 1.2 specification (used by ROS2)
- **Byte Order:** Little-endian (LE) is standard for ROS2
- **Encapsulation:** Messages include a 4-byte encapsulation header
  - Bytes 0-1: Encapsulation kind (0x0000 for CDR_LE, 0x0001 for CDR_BE)
  - Bytes 2-3: Options (typically 0x0000)

### Message Structure

ROS2 messages serialized with CDR follow this structure:

```
[4-byte header] [serialized message data]
```

The message data is serialized according to the message definition (.msg files) with:

- **Primitive types:** Serialized directly (int32, float64, bool, etc.)
- **Strings:** Length-prefixed (4-byte uint32 length + UTF-8 bytes)
- **Arrays:** Length-prefixed for dynamic arrays, fixed for static arrays
- **Nested messages:** Recursively serialized
- **Alignment:** Fields are aligned to their natural alignment (4-byte for int32, 8-byte for float64)

## Browser Implementation

### Libraries Used

We use **@foxglove/rosmsg2-serialization** for CDR deserialization in the browser:

```typescript
import { MessageReader } from '@foxglove/rosmsg2-serialization'
```

**Why @foxglove/rosmsg2-serialization?**

- Battle-tested library from Foxglove (ROS visualization platform)
- Handles CDR 1.2 specification correctly
- Supports full ROS2 message definition syntax
- No native dependencies (pure JavaScript/TypeScript)
- Works in browser environment

### Message Schema Definition

Schemas must be defined in ROS2 .msg format with full dependency resolution:

```typescript
// Example: CarState message schema
const SCHEMAS: Record<string, string> = {
  'prism_msgs/CarState': `std_msgs/Header header
geometry_msgs/Pose pose
geometry_msgs/Twist velocity
float64 current_steering_angle
${'='.repeat(80)}
MSG: std_msgs/Header
builtin_interfaces/Time stamp
string frame_id
${'='.repeat(80)}
MSG: builtin_interfaces/Time
int32 sec
uint32 nanosec
...
`,
}
```

**Requirements:**

- All nested message types must be included
- Use `${'='.repeat(80)}` as separator between message definitions
- Format: `MSG: package_name/MessageType`

### Deserialization Pipeline

1. **Receive Zenoh Sample:**

   ```typescript
   const subscriber = await session.declareSubscriber(keyExpr, {
     handler: (sample) => { ... }
   })
   ```

2. **Extract CDR Bytes:**

   ```typescript
   const payloadBytes = sample.payload().toBytes()
   ```

3. **Deserialize with Schema:**

   ```typescript
   const reader = getReader('prism_msgs/CarState')
   const message = reader.readMessage(payloadBytes)
   ```

4. **Access Typed Data:**
   ```typescript
   const velocity = message.velocity.linear.x
   const steeringAngle = message.current_steering_angle
   ```

## Implementation Details

### CDR Reader Factory (`cdr.ts`)

```typescript
export function getReader(typeName: string): MessageReader {
  const cached = readerCache.get(typeName)
  if (cached) return cached

  const defs = defsFor(typeName)
  const reader = new FoxgloveReader(defs)
  readerCache.set(typeName, reader)
  return reader
}
```

**Features:**

- Schema caching for performance
- Lazy initialization
- Type-safe message definitions

### Error Handling

Deserialization can fail for several reasons:

- **Schema mismatch:** Message structure doesn't match schema
- **Malformed data:** Corrupted or incomplete CDR payload
- **Wrong message type:** Subscribed to wrong topic

**Implementation:**

```typescript
try {
  const message = reader.readMessage(payloadBytes)
  // Process message
} catch (err) {
  console.error('Deserialization failed:', err)
  // Show error to user
}
```

## Assumptions and Limitations

### Assumptions

1. **Fixed Message Definitions**
   - Message schemas are hardcoded in `cdr.ts`
   - Changes to ROS2 message definitions require frontend code updates
   - No runtime schema discovery

2. **CDR Encoding Format**
   - Assumes CDR 1.2 (OMG standard used by ROS2)
   - Assumes little-endian byte order (ROS2 default)
   - Assumes standard 4-byte encapsulation header

3. **Zenoh Protocol**
   - Messages arrive via Zenoh pub-sub without service framing
   - No attachment metadata required for topic messages (unlike service calls)
   - Payload is pure CDR-encoded ROS2 message

4. **Browser Environment**
   - No access to ROS2 type introspection
   - No dynamic message generation
   - Must define all schemas ahead of time

### Limitations

1. **Static Schema Definitions**
   - **Impact:** Cannot handle arbitrary message types at runtime
   - **Workaround:** Add new schemas to `cdr.ts` as needed
   - **Future:** Could load schemas from a schema registry service

2. **Manual Schema Maintenance**
   - **Impact:** Schema updates must be manually synchronized with ROS2 workspace
   - **Risk:** Schema drift if ROS2 messages change
   - **Mitigation:** Document schema version in code comments

3. **No Type Validation**
   - **Impact:** Runtime errors if message structure doesn't match schema
   - **Mitigation:** Wrap deserialization in try-catch blocks
   - **Future:** Consider schema validation layer

4. **Performance Considerations**
   - **Message Rate:** Limited by JavaScript single-threaded execution
   - **History:** Keep only last N messages to prevent memory issues
   - **Recommendation:** Limit subscription to 10-30 Hz for browser clients

5. **Complex Types**
   - **Unsupported:** Currently no support for:
     - Bounded/unbounded sequences with complex constraints
     - ROS2 actions (only topics and services)
     - Binary blobs larger than ~1MB (browser memory limits)

## Tested Message Types

✅ **Working:**

- `prism_msgs/CarState` - Vehicle telemetry
- `rcl_interfaces/Parameter` - Parameter values
- `rcl_interfaces/SetParametersResult` - Service responses
- `rcl_interfaces/ParameterDescriptor` - Parameter metadata

⚠️ **Untested:**

- `prism_msgs/ConeArray` - Cone map data
- `nav_msgs/Path` - Racing path
- Large arrays (>100 elements)

## Performance Characteristics

Based on manual testing with CarState messages (~200 bytes):

- **Deserialization Time:** <1ms per message
- **Memory Usage:** ~50 bytes per cached reader
- **Message Rate:** Handles 10 Hz stream without frame drops
- **History Limit:** 100 messages (~20KB total)

## Future Improvements

1. **Schema Registry Integration**
   - Fetch schemas dynamically from a schema service
   - Automatically generate TypeScript types
   - Version compatibility checking

2. **Message Validation**
   - Validate message structure before deserialization
   - Better error messages for schema mismatches
   - Field-level validation (ranges, constraints)

3. **Performance Optimization**
   - Web Workers for deserialization
   - Streaming deserialization for large messages
   - Binary protocol buffers as alternative to CDR

4. **Developer Experience**
   - Code generation from .msg files
   - Hot-reload for schema changes
   - Browser DevTools integration

## References

- **OMG CDR Specification:** https://www.omg.org/spec/DDSI-RTPS/2.3/PDF (Section 10)
- **ROS2 Serialization:** https://design.ros2.org/articles/generated_interfaces_cpp.html
- **Foxglove rosmsg:** https://github.com/foxglove/rosmsg
- **Zenoh-TS Documentation:** https://github.com/eclipse-zenoh/zenoh-ts

## Related Files

- `frontend/src/lib/cdr.ts` - Schema definitions and reader factory
- `frontend/src/components/zenoh-browser-connection/PubSubTest.tsx` - Deserialization usage example
- `integration-testbed/contracts/protocol.json` - Zenoh key expressions and message types
