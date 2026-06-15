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
  /** Topic: ROS 2 parameter events for live parameter-change notifications */
  parameterEvents: string
  /** Simulation control: pause or resume the simulation */
  pauseSimulation: string
  /** Simulation control: reset the simulation to initial state */
  resetSimulation: string
  /** Simulation control: load a procedurally generated random track */
  loadRandomTrack: string
  /** Simulation control: validate a track JSON without applying it */
    validateTrack: string
    /** Simulation control: load and apply a track JSON */
    loadTrack: string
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

  return {
    getParameters: services['/dv_path_follower/get_parameters'],
    setParameters: services['/dv_path_follower/set_parameters'],
    parameterEvents: topics['/parameter_events'],
    pauseSimulation: services['/fsds/prism/pause_simulation'],
    resetSimulation: services['/fsds/prism/reset_simulation'],
    loadRandomTrack: services['/fsds/prism/load_random_track'],
    validateTrack: services['/fsds/prism/validate_track'],
    loadTrack: services['/fsds/prism/load_track'],
    simStatus: topics['/fsds/prism/status'],
  }
}
