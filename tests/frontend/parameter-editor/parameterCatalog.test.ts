import { describe, it, expect } from 'vitest'
import {
  PARAMETER_CATALOG,
  PARAMETER_GROUPS,
  catalogByName,
  displayParamLabel,
} from '@/lib/parameterCatalog'
import { validateParam } from '@/lib/parameterService'

// The catalog is hand-maintained data that drives the schema-driven editor
// (FR-02). These tests guard its internal consistency so a typo can't ship a
// broken control (e.g. an unreachable range or a group pointing at a dead name).
describe('parameter catalog: data integrity', () => {
  /**
   * NFR-6 guard: every numeric parameter must have at least one explicit constraint
   * (min, max, or a cross-parameter reference). An unconstrained parameter could
   * let an arbitrary value reach the controller, bypassing the safety envelope.
   */
  it('every numeric parameter has at least one constraint bound (NFR-6)', () => {
    for (const p of PARAMETER_CATALOG) {
      if (p.rosType === 'bool') continue
      const hasConstraint =
        p.min !== null ||
        p.max !== null ||
        p.minCrossParam !== undefined ||
        p.maxCrossParam !== undefined
      expect(
        hasConstraint,
        `'${p.name}' (${p.rosType}) has no constraint — add min, max, or a cross-param reference`,
      ).toBe(true)
    }
  })

  it('has unique parameter names', () => {
    const names = PARAMETER_CATALOG.map((p) => p.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('every spec has a sane min/max range (min <= max when both are set)', () => {
    for (const p of PARAMETER_CATALOG) {
      if (p.min !== null && p.max !== null) {
        expect(p.min, `${p.name} min<=max`).toBeLessThanOrEqual(p.max)
      }
    }
  })

  it('every spec default value passes its own validator', () => {
    const current = new Map<string, number | boolean>()
    for (const p of PARAMETER_CATALOG) {
      expect(validateParam(p, p.default, current), `${p.name} default`).toBeNull()
    }
  })

  it('cross-parameter references point at real catalog entries', () => {
    const names = new Set(PARAMETER_CATALOG.map((p) => p.name))
    for (const p of PARAMETER_CATALOG) {
      if (p.minCrossParam) expect(names.has(p.minCrossParam), `${p.name}.minCrossParam`).toBe(true)
      if (p.maxCrossParam) expect(names.has(p.maxCrossParam), `${p.name}.maxCrossParam`).toBe(true)
    }
  })
})

describe('parameter catalog: groups', () => {
  it('every grouped parameter name exists in the catalog', () => {
    const names = new Set(PARAMETER_CATALOG.map((p) => p.name))
    for (const group of PARAMETER_GROUPS) {
      for (const name of group.params) {
        expect(names.has(name), `${group.label} -> ${name}`).toBe(true)
      }
    }
  })

  it('does not list the same parameter in two groups', () => {
    const all = PARAMETER_GROUPS.flatMap((g) => g.params)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('catalogByName', () => {
  it('indexes every spec by name', () => {
    const map = catalogByName()
    expect(map.size).toBe(PARAMETER_CATALOG.length)
    expect(map.get('target_speed_mps')?.rosType).toBe('double')
  })
})

describe('displayParamLabel', () => {
  it('uses the explicit label and appends the unit', () => {
    expect(displayParamLabel({ ...PARAMETER_CATALOG[0] })).toBe('Target speed, m/s')
  })

  it('falls back to a humanized name when no label is set', () => {
    const spec = PARAMETER_CATALOG.find((p) => !p.label && !p.unit)!
    expect(displayParamLabel(spec)).toMatch(/^[A-Z]/)
    expect(displayParamLabel(spec)).not.toContain('_')
  })
})
