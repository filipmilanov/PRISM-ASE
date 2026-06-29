import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { contractKeyExprs } from '@/lib/contractKeyExprs'
import type { ProtocolContract } from '@/zenoh/protocol'

/**
 * Contract test (runnable now, no Docker): the frontend's key-expression
 * resolver is run against the REAL shared contract artifact that the adapter
 * publishes — `ros2-dv-stack/contracts/protocol.json` — the same file
 * `vite.config.ts` serves to the browser at `/contracts/protocol.json`.
 *
 * It guards against contract drift: if the backend renames or drops a service
 * or topic the frontend depends on, this fails in CI instead of at runtime in
 * the field.
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const CONTRACT_PATH = resolve(repoRoot, 'ros2-dv-stack/contracts/protocol.json')

const contract = JSON.parse(readFileSync(CONTRACT_PATH, 'utf-8')) as ProtocolContract

// Topics the telemetry / sim-control layers subscribe to. Each must exist in the
// shipped contract or the corresponding panel goes dark at runtime.
const REQUIRED_TOPICS = [
  '/fsds/testing_only/odom',
  '/fsds/control_command',
  '/fsds/prism/testing_only/extra_info',
  '/fsds/testing_only/controller_probe',
  '/fsds/wheel_states',
  '/fsds/prism/status',
  '/parameter_events',
  '/clock',
]

describe('protocol contract (real artifact)', () => {
  it('resolves every REQUIRED frontend key expression to a non-empty string', () => {
    const keys = contractKeyExprs(contract)
    expect(keys).not.toBeNull()
    for (const required of [
      'getParameters',
      'setParameters',
      'parameterEvents',
      'pauseSimulation',
      'resetSimulation',
      'loadRandomTrack',
      'simStatus',
    ] as const) {
      expect(keys![required], `missing required key expression: ${required}`).toBeTruthy()
      expect(typeof keys![required]).toBe('string')
    }
  })

  it('exposes the optional capabilities this backend advertises', () => {
    const keys = contractKeyExprs(contract)!
    // These are present in the current contract; assert the resolver surfaces them.
    expect(keys.optimizeRaceline).toBeTruthy()
    expect(keys.getRacelineOptimizerStatus).toBeTruthy()
    expect(keys.getSafetyStop).toBeTruthy()
    expect(keys.setSafetyStop).toBeTruthy()
    expect(keys.safetyStopState).toBeTruthy()
    expect(keys.loadedTrack).toBeTruthy()
  })

  it('publishes a key expression for every telemetry topic the UI subscribes to', () => {
    for (const topic of REQUIRED_TOPICS) {
      expect(contract.zenoh.topics[topic], `contract missing topic ${topic}`).toBeTruthy()
    }
  })

  it('contains no unresolved PHASE0_REQUIRED sentinel placeholders', () => {
    expect(JSON.stringify(contract)).not.toContain('PHASE0_REQUIRED')
  })

  it('namespaces every zenoh key expression with the configured ROS domain id', () => {
    // Key expressions are "<domainId>/<topic>/<type>/<hash>" — a cheap structural
    // sanity check that the contract was generated for a single, consistent domain.
    const domain = String(contract.rosDomainId)
    for (const ke of Object.values(contract.zenoh.topics)) {
      expect(ke.startsWith(`${domain}/`), `topic ke not in domain ${domain}: ${ke}`).toBe(true)
    }
  })
})
