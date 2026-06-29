import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { PARAMETER_CATALOG } from '@/lib/parameterCatalog'

/**
 * NFR-7 architecture guard.
 *
 * PRISM targets a single EDGE17 car; multi-car is an explicit non-goal. This
 * test makes that boundary executable: it fails if a fleet/multi-car pattern
 * ever leaks into the protocol contract, the parameter catalog, or the
 * dependency list (see `tests/nfr/NFR-Test-Strategy.md` → NFR-7).
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const CONTRACT = JSON.parse(
  readFileSync(resolve(repoRoot, 'ros2-dv-stack/contracts/protocol.json'), 'utf-8'),
)
const pkg = JSON.parse(readFileSync(resolve(repoRoot, 'frontend/package.json'), 'utf-8'))
const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }

// Patterns that indicate multi-car/fleet coupling in a ROS path or dep name.
const MULTI_CAR_PATH_PATTERNS = [/_\d+\//, /\[\d+\]/, /\/car_\d/, /\/robot_\d/, /\/vehicle_\d/]
const FLEET_DEP_PATTERNS = [/fleet/i, /multi.?car/i, /multi.?vehicle/i, /multi.?robot/i, /formation/i]

describe('NFR-7 — single EDGE17 car: no multi-car coupling', () => {
  it('all ROS paths in the protocol contract are singular (no array index or per-car suffix)', () => {
    const allPaths = [
      ...Object.keys(CONTRACT.zenoh.services),
      ...Object.keys(CONTRACT.zenoh.topics),
    ]
    for (const path of allPaths) {
      for (const pattern of MULTI_CAR_PATH_PATTERNS) {
        expect(
          pattern.test(path),
          `contract path '${path}' matches multi-car pattern ${pattern}`,
        ).toBe(false)
      }
    }
  })

  it('set_parameters services target singular nodes (no controller array)', () => {
    const setParamServices = Object.keys(CONTRACT.zenoh.services).filter((k) =>
      k.endsWith('/set_parameters'),
    )
    expect(setParamServices.length).toBeGreaterThan(0)
    for (const svc of setParamServices) {
      for (const pattern of MULTI_CAR_PATH_PATTERNS) {
        expect(
          pattern.test(svc),
          `set_parameters service '${svc}' matches multi-car pattern`,
        ).toBe(false)
      }
    }
  })

  it('parameter catalog names contain no per-vehicle index', () => {
    // A multi-car refactor would introduce names like 'car_0_target_speed_mps'.
    for (const spec of PARAMETER_CATALOG) {
      expect(
        /[_/]\d+[_/]/.test(spec.name),
        `parameter name '${spec.name}' looks like it carries a vehicle index`,
      ).toBe(false)
    }
  })

  it('frontend dependencies include no fleet or multi-vehicle management library', () => {
    for (const name of Object.keys(allDeps)) {
      for (const pattern of FLEET_DEP_PATTERNS) {
        expect(
          pattern.test(name),
          `dependency '${name}' matches fleet/multi-car pattern ${pattern}`,
        ).toBe(false)
      }
    }
  })
})
