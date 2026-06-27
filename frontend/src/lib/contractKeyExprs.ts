/**
 * Centralized extraction of all Zenoh key expressions from the protocol contract.
 *
 * All route-level components and providers should use this helper instead of
 * reaching into `contract.zenoh.services[…]` / `contract.zenoh.topics[…]` directly.
 */

import type { ProtocolContract } from '../zenoh/protocol'

export type AllKeyExpressions = {
  /** Parameter service: fetch all tunable parameters */
  getParameters: string
  /** Parameter service: set a single tunable parameter */
  setParameters: string
  /** Path follower service: fetch the active raceline */
  getRaceline?: string
  /** Path follower service: replace the active raceline */
  setRaceline?: string
  /** Path follower service: fetch current manual safety-stop state */
  getSafetyStop?: string
  /** Path follower service: engage or disengage manual safety stop */
  setSafetyStop?: string
  /** Topic: authoritative manual safety-stop state */
  safetyStopState?: string
  /** Topic: ROS 2 parameter events for live parameter-change notifications */
  parameterEvents: string
  /** Topic: current simulator track definition JSON */
  loadedTrack?: string
  /** Raceline optimizer service: availability and capabilities */
  getRacelineOptimizerStatus?: string
  /** Raceline optimizer service: compute an optimized raceline */
  optimizeRaceline?: string
  /** Simulation control: pause or resume the simulation */
  pauseSimulation: string
  /** Simulation control: reset the simulation to initial state */
  resetSimulation: string
  /** Simulation control: load a procedurally generated random track */
  loadRandomTrack: string
  /** Simulation control: load an explicit track definition JSON */
  loadTrack?: string
  /** Topic: simulation status (connected + paused) */
  simStatus: string
}

/**
 * Extract all known key expressions from the protocol contract.
 * Returns `null` when the contract has not been loaded yet.
 */
export function contractKeyExprs(contract: ProtocolContract | null): AllKeyExpressions | null {
  if (!contract) return null

  const { services, topics } = contract.zenoh

  function req<T>(value: T | undefined, name: string): T {
    if (value === undefined) {
      throw new Error(
        `Required key expression not found in protocol contract: ${name}. ` +
          `The connected backend may not support this feature.`,
      )
    }
    return value
  }

  return {
    getParameters: req(services['/dv_path_follower/get_parameters'], 'getParameters'),
    setParameters: req(services['/dv_path_follower/set_parameters'], 'setParameters'),
    getRaceline: services['/dv_path_follower/get_raceline'],
    setRaceline: services['/dv_path_follower/set_raceline'],
    getSafetyStop: services['/dv_path_follower/get_safety_stop'],
    setSafetyStop: services['/dv_path_follower/set_safety_stop'],
    safetyStopState: topics['/dv_path_follower/safety_stop_state'],
    parameterEvents: req(topics['/parameter_events'], 'parameterEvents'),
    loadedTrack: topics['/fsds/prism/loaded_track'],
    getRacelineOptimizerStatus: services['/dv_raceline_optimizer/get_status'],
    optimizeRaceline: services['/dv_raceline_optimizer/optimize_raceline'],
    pauseSimulation: req(services['/fsds/prism/pause_simulation'], 'pauseSimulation'),
    resetSimulation: req(services['/fsds/prism/reset_simulation'], 'resetSimulation'),
    loadRandomTrack: req(services['/fsds/prism/load_random_track'], 'loadRandomTrack'),
    loadTrack: services['/fsds/prism/load_track'],
    simStatus: req(topics['/fsds/prism/status'], 'simStatus'),
  }
}
