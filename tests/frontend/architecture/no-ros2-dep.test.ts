import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

/**
 * NFR-8 maintainability guard (runnable now, no Docker).
 *
 * The PRISM architecture boundary is: *only the adapter node touches ROS 2*. The
 * browser speaks to the car exclusively over Zenoh (`@eclipse-zenoh/zenoh-ts`)
 * and never links a ROS 2 client/runtime. This test makes that boundary an
 * executable invariant instead of a review opinion — it fails in CI the moment a
 * ROS 2 runtime dependency leaks into the frontend (see
 * `tests/nfr/NFR-Test-Strategy.md` → NFR-8, and the sibling drift guard
 * `shared/protocolContract.test.ts`).
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PACKAGE_JSON_PATH = resolve(repoRoot, 'frontend/package.json')

interface PackageJson {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

const pkg = JSON.parse(readFileSync(PACKAGE_JSON_PATH, 'utf-8')) as PackageJson
const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }
const depNames = Object.keys(allDeps)

// ROS 2 *runtime / client / transport* packages. If any of these appear, the
// frontend has crossed the boundary and is talking to ROS 2 directly.
//
// NOTE: this deliberately does NOT match `@foxglove/rosmsg` /
// `@foxglove/rosmsg2-serialization`. Those are pure CDR (de)serialization
// libraries — they encode/decode message bytes that already arrived over Zenoh
// and carry no ROS 2 runtime or transport. They are allowed by design.
const ROS2_RUNTIME_PATTERNS: RegExp[] = [
  /^rclnodejs$/, // ROS 2 Node.js client library
  /^rclpy$/, // ROS 2 Python client (defensive; never valid in package.json)
  /^roslib(js)?$/, // rosbridge websocket transport
  /^rosbridge/, // rosbridge suite
  /^ros2(-|$)/, // any ros2-* runtime package
  /^@robostack\//, // conda-forge ROS distributions
  /^@ros\//, // hypothetical official ROS npm scope
]

describe('NFR-8 — frontend respects the ROS 2 boundary', () => {
  it('declares no ROS 2 runtime/client/transport dependency', () => {
    const offenders = depNames.filter((name) =>
      ROS2_RUNTIME_PATTERNS.some((pattern) => pattern.test(name)),
    )
    expect(
      offenders,
      `frontend must not depend on ROS 2 directly — only the adapter does. ` +
        `Offending dependencies: ${offenders.join(', ')}`,
    ).toEqual([])
  })

  it('uses zenoh-ts as its one and only car transport', () => {
    // The single sanctioned link to the car. If it ever disappears, the boundary
    // hasn't eroded — but the app has no transport, which is just as wrong.
    expect(depNames).toContain('@eclipse-zenoh/zenoh-ts')

    // And there is no *second*, competing transport sneaking in alongside it.
    const otherTransports = depNames.filter(
      (name) =>
        name !== '@eclipse-zenoh/zenoh-ts' &&
        /(^|[/@-])(zenoh|rosbridge|roslib|mqtt|grpc)([/-]|$)/.test(name),
    )
    expect(
      otherTransports,
      `the frontend's only transport must be @eclipse-zenoh/zenoh-ts; found also: ${otherTransports.join(', ')}`,
    ).toEqual([])
  })

  it('treats @foxglove/rosmsg* as serialization-only (allowed), not a ROS runtime', () => {
    // Guards the guard: assert the serialization libs are present AND that the
    // runtime patterns above genuinely do not flag them, so a future tightening
    // of the regex can't silently start failing on a legitimate dependency.
    const serializationLibs = depNames.filter((name) => name.startsWith('@foxglove/rosmsg'))
    expect(serializationLibs.length).toBeGreaterThan(0)
    for (const lib of serializationLibs) {
      expect(
        ROS2_RUNTIME_PATTERNS.some((pattern) => pattern.test(lib)),
        `${lib} is serialization-only and must not be treated as a ROS 2 runtime dep`,
      ).toBe(false)
    }
  })
})
