import { describe, it, expect } from 'vitest'
import { SceneState } from '@/components/telemetry-view/domain/sceneState'
import type { CarDatum } from '@/zenoh/types'

function carDatum(stampNs: bigint | null, posX = 0): CarDatum {
  return {
    pose: { position: { x: posX, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
    velocity: { linear: { x: 0, y: 0, z: 0 }, angular: { x: 0, y: 0, z: 0 } },
    steeringAngleRad: 0,
    stampLabel: 'n/a',
    stampNs,
  }
}

describe('telemetry-view SceneState reducer', () => {
  it('starts in the connecting state with empty data', () => {
    const snap = new SceneState().getSnapshot()
    expect(snap.connection.state).toBe('connecting')
    expect(snap.car).toBeNull()
    expect(snap.parameters.size).toBe(0)
  })

  it('applies a status event and reports a change', () => {
    const state = new SceneState()
    const { snapshot, changed } = state.apply({
      type: 'status',
      state: 'live',
      message: 'streaming',
      receivedAtMs: 1000,
    })
    expect(changed).toBe(true)
    expect(snapshot.connection).toMatchObject({ state: 'live', message: 'streaming', updatedAtMs: 1000 })
  })

  it('deduplicates a car update carrying the same stamp (no redundant render)', () => {
    const state = new SceneState()
    expect(state.apply({ type: 'car', car: carDatum(42n, 1) }).changed).toBe(true)
    const second = state.apply({ type: 'car', car: carDatum(42n, 999) })
    expect(second.changed).toBe(false)
    // The duplicate stamp is ignored, so the position is not overwritten.
    expect(second.snapshot.car?.pose.position.x).toBe(1)
  })

  it('accepts a car update with a new stamp', () => {
    const state = new SceneState()
    state.apply({ type: 'car', car: carDatum(1n, 1) })
    const next = state.apply({ type: 'car', car: carDatum(2n, 2) })
    expect(next.changed).toBe(true)
    expect(next.snapshot.car?.pose.position.x).toBe(2)
  })

  it('merges parameter updates by name rather than replacing the map', () => {
    const state = new SceneState()
    state.apply({ type: 'parameters', params: [{ name: 'a', value: 1, updatedAt: 0 }] })
    const merged = state.apply({
      type: 'parameters',
      params: [{ name: 'b', value: 2, updatedAt: 0 }, { name: 'a', value: 9, updatedAt: 1 }],
    })
    expect(merged.snapshot.parameters.get('a')?.value).toBe(9)
    expect(merged.snapshot.parameters.get('b')?.value).toBe(2)
    expect(merged.snapshot.parameters.size).toBe(2)
  })

  it('returns an isolated snapshot (mutating it does not corrupt internal state)', () => {
    const state = new SceneState()
    const snap = state.apply({ type: 'extraInfo', dooCounter: 1, laps: 2, stampNs: null }).snapshot
    snap.parameters.set('rogue', { name: 'rogue', value: 0, updatedAt: 0 })
    snap.extraInfo!.laps = 999
    const fresh = state.getSnapshot()
    expect(fresh.parameters.has('rogue')).toBe(false)
    expect(fresh.extraInfo?.laps).toBe(2)
  })

  it('treats two car updates as distinct when either stamp is null (cannot dedup)', () => {
    const state = new SceneState()
    state.apply({ type: 'car', car: carDatum(null, 1) })
    const next = state.apply({ type: 'car', car: carDatum(null, 2) })
    expect(next.changed).toBe(true)
    expect(next.snapshot.car?.pose.position.x).toBe(2)
  })

  it('stores a control command', () => {
    const state = new SceneState()
    const { snapshot, changed } = state.apply({
      type: 'controlCommand',
      throttle: 0.8,
      steering: -0.1,
      brake: 0,
      stampNs: 5n,
    })
    expect(changed).toBe(true)
    expect(snapshot.controlCommand).toEqual({ throttle: 0.8, steering: -0.1, brake: 0 })
  })

  it('stores a controller probe and a wheel-states datum (as isolated copies)', () => {
    const state = new SceneState()
    const probe = { crossTrackError: 0.2, stampNs: 1n } as never
    const wheels = { flRpm: 100, stampNs: 1n } as never
    const afterProbe = state.apply({ type: 'controllerProbe', probe }).snapshot.controllerProbe
    const afterWheels = state.apply({ type: 'wheelStates', wheelStates: wheels }).snapshot.wheelStates
    // The snapshot defensively copies, so compare by value, not reference.
    expect(afterProbe).toEqual(probe)
    expect(afterWheels).toEqual(wheels)
  })

  it('stores the sim clock time', () => {
    const state = new SceneState()
    const { snapshot } = state.apply({ type: 'simClock', simTimeSec: 42.5, stampNs: null })
    expect(snapshot.simTimeSec).toBe(42.5)
  })
})
