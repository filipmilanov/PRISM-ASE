import { describe, it, expect } from 'vitest'
import { CONE_MODEL_URL, CONE_LABEL } from '@/components/cone-map/ConeModels'
import type { ConeColor } from '@/components/cone-map/types'

const ALL_COLORS: ConeColor[] = [0, 1, 2, 3, 4]

describe('cone-map ConeModels lookup tables', () => {
  it('maps every Formula Student cone color to a label and a model URL', () => {
    for (const color of ALL_COLORS) {
      expect(CONE_LABEL[color]).toBeTruthy()
      expect(CONE_MODEL_URL[color]).toMatch(/\.glb$/)
    }
  })

  it('uses the documented FS color semantics', () => {
    expect(CONE_LABEL[1]).toBe('Yellow')
    expect(CONE_LABEL[2]).toBe('Blue')
    expect(CONE_LABEL[3]).toBe('Orange (small)')
    expect(CONE_LABEL[4]).toBe('Orange (big)')
  })

  it('points small and big orange cones at distinct glb assets', () => {
    expect(CONE_MODEL_URL[3]).toContain('mini-orange')
    expect(CONE_MODEL_URL[4]).toContain('big-orange')
    expect(CONE_MODEL_URL[3]).not.toBe(CONE_MODEL_URL[4])
  })
})
