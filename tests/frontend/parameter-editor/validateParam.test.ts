import { describe, it, expect } from 'vitest'
import { validateParam } from '@/lib/parameterService'
import type { ParamSpec } from '@/lib/parameterCatalog'

// A minimal spec factory; only the fields validateParam reads matter here.
function spec(overrides: Partial<ParamSpec> = {}): ParamSpec {
  return {
    name: 'p',
    rosType: 'double',
    default: 0,
    min: null,
    max: null,
    minExclusive: false,
    maxExclusive: false,
    description: '',
    ...overrides,
  }
}

const NO_CROSS = new Map<string, number | boolean>()

describe('parameter-editor validateParam', () => {
  describe('type checking', () => {
    it('accepts a boolean for a bool param and rejects a number', () => {
      const s = spec({ rosType: 'bool' })
      expect(validateParam(s, true, NO_CROSS)).toBeNull()
      expect(validateParam(s, 1 as unknown as boolean, NO_CROSS)).toMatch(/must be a boolean/)
    })

    it('rejects NaN for numeric params', () => {
      expect(validateParam(spec(), NaN, NO_CROSS)).toMatch(/must be a number/)
    })

    it('rejects a non-integer for an int param but accepts a whole number', () => {
      const s = spec({ rosType: 'int' })
      expect(validateParam(s, 3.5, NO_CROSS)).toMatch(/must be an integer/)
      expect(validateParam(s, 4, NO_CROSS)).toBeNull()
    })
  })

  describe('inclusive bounds', () => {
    const s = spec({ min: 0.5, max: 10 })
    it('accepts values inside and on the boundary', () => {
      expect(validateParam(s, 0.5, NO_CROSS)).toBeNull()
      expect(validateParam(s, 10, NO_CROSS)).toBeNull()
      expect(validateParam(s, 5, NO_CROSS)).toBeNull()
    })
    it('rejects values outside the range with a helpful message', () => {
      expect(validateParam(s, 0.4, NO_CROSS)).toMatch(/>= 0.5/)
      expect(validateParam(s, 10.1, NO_CROSS)).toMatch(/<= 10/)
    })
  })

  describe('exclusive bounds', () => {
    const s = spec({ min: 0, max: 1, minExclusive: true, maxExclusive: true })
    it('rejects the boundary values themselves', () => {
      expect(validateParam(s, 0, NO_CROSS)).toMatch(/> 0/)
      expect(validateParam(s, 1, NO_CROSS)).toMatch(/< 1/)
    })
    it('accepts a value strictly inside', () => {
      expect(validateParam(s, 0.5, NO_CROSS)).toBeNull()
    })
  })

  describe('cross-parameter bounds', () => {
    it('resolves the lower bound from another parameter value', () => {
      const s = spec({ name: 'max_speed', minCrossParam: 'min_speed' })
      const current = new Map<string, number | boolean>([['min_speed', 5]])
      expect(validateParam(s, 4, current)).toMatch(/>= 5/)
      expect(validateParam(s, 6, current)).toBeNull()
    })

    it('falls back to the static bound when the cross param is absent', () => {
      const s = spec({ min: 1, minCrossParam: 'min_speed' })
      expect(validateParam(s, 0.5, NO_CROSS)).toMatch(/>= 1/)
    })
  })
})
