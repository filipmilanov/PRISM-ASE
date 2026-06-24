import { describe, it, expect } from 'vitest'
import { EntityPath } from '@/components/telemetry-view/rerun/entityPaths'

// These strings are the rerun entity tree keys. A collision would silently make
// two telemetry signals overwrite each other in the viewer, so the invariants
// (uniqueness + well-formed hierarchy) are worth guarding.
describe('telemetry-view rerun EntityPath', () => {
  const paths = Object.values(EntityPath)

  it('every entity path is unique', () => {
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('every entity path is an absolute slash-rooted path', () => {
    for (const p of paths) {
      expect(p.startsWith('/')).toBe(true)
      expect(p).not.toMatch(/\/\//) // no empty segments
      expect(p.endsWith('/')).toBe(false)
    }
  })

  it('keeps the car model parts nested under the car entity', () => {
    expect(EntityPath.carModel.startsWith(EntityPath.car + '/')).toBe(true)
    for (const wheel of [
      EntityPath.wheelFl,
      EntityPath.wheelFr,
      EntityPath.wheelRl,
      EntityPath.wheelRr,
    ]) {
      expect(wheel.startsWith(EntityPath.carModel + '/')).toBe(true)
    }
  })
})
