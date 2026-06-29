import { describe, it, expect } from 'vitest'
import { contractKeyExprs } from '@/lib/contractKeyExprs'
import type { ProtocolContract } from '@/zenoh/protocol'

// Minimal contract containing exactly the required services/topics, plus the
// optional raceline-optimizer service. Interfaces are irrelevant to this helper.
function contract(
  overrides: { services?: Record<string, string>; topics?: Record<string, string> } = {},
): ProtocolContract {
  return {
    rosDomainId: 0,
    zenoh: {
      services: {
        '/dv_path_follower/get_parameters': 'ke/get_params',
        '/dv_path_follower/set_parameters': 'ke/set_params',
        '/fsds/prism/pause_simulation': 'ke/pause',
        '/fsds/prism/reset_simulation': 'ke/reset',
        '/fsds/prism/load_random_track': 'ke/load_random',
        '/dv_raceline_optimizer/optimize_raceline': 'ke/optimize',
        ...overrides.services,
      },
      topics: {
        '/parameter_events': 'ke/param_events',
        '/fsds/prism/status': 'ke/sim_status',
        ...overrides.topics,
      },
    },
    interfaces: { services: {}, topics: {} },
  }
}

describe('contractKeyExprs', () => {
  it('returns null when no contract is loaded yet', () => {
    expect(contractKeyExprs(null)).toBeNull()
  })

  it('extracts the required service and topic key expressions', () => {
    const keys = contractKeyExprs(contract())!
    expect(keys.getParameters).toBe('ke/get_params')
    expect(keys.setParameters).toBe('ke/set_params')
    expect(keys.parameterEvents).toBe('ke/param_events')
    expect(keys.pauseSimulation).toBe('ke/pause')
    expect(keys.resetSimulation).toBe('ke/reset')
    expect(keys.loadRandomTrack).toBe('ke/load_random')
    expect(keys.simStatus).toBe('ke/sim_status')
  })

  it('passes through optional capabilities when present', () => {
    const keys = contractKeyExprs(contract())!
    expect(keys.optimizeRaceline).toBe('ke/optimize')
  })

  it('leaves optional capabilities undefined when the backend omits them', () => {
    const keys = contractKeyExprs(contract())!
    expect(keys.getRaceline).toBeUndefined()
    expect(keys.safetyStopState).toBeUndefined()
    expect(keys.loadedTrack).toBeUndefined()
  })

  it('throws a descriptive error when a required key expression is missing', () => {
    const broken = contract()
    delete broken.zenoh.services['/dv_path_follower/get_parameters']
    expect(() => contractKeyExprs(broken)).toThrow(/getParameters/)
  })
})
