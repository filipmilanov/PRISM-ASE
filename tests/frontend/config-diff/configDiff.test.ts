import { describe, it, expect } from 'vitest'
import {
  parseConfigFile,
  buildCurrentConfig,
  configLabel,
  diffConfigs,
  summarizeDiff,
  type ConfigValue,
  type LoadedConfig,
} from '@/lib/configDiff'
import { PARAMETER_CATALOG } from '@/lib/parameterCatalog'

// A minimal i18next-style translator: echoes the key so assertions stay readable.
const t = ((key: string) => `T:${key}`) as unknown as Parameters<typeof configLabel>[1]

function fileConfig(parameters: Record<string, ConfigValue>, label = 'export.json'): LoadedConfig {
  return { source: 'file', label, parameters }
}

describe('configDiff — parseConfigFile', () => {
  it('rejects content that is not valid JSON', () => {
    const { config, errorKey } = parseConfigFile('{not json', 'broken.json')
    expect(config).toBeNull()
    expect(errorKey).toBe('configDiff.errors.parseFailed')
  })

  it.each([
    ['a JSON array', '[]'],
    ['a primitive', '42'],
    ['an object without a parameters key', '{"version":1}'],
    ['parameters that is itself an array', '{"parameters":[]}'],
    ['parameters that is null', '{"parameters":null}'],
  ])('rejects %s as an invalid file', (_label, text) => {
    const { config, errorKey } = parseConfigFile(text, 'x.json')
    expect(config).toBeNull()
    expect(errorKey).toBe('configDiff.errors.invalidFile')
  })

  it('rejects a file whose parameters contain no primitive values', () => {
    const text = JSON.stringify({ parameters: { nested: { a: 1 }, list: [1, 2] } })
    const { config, errorKey } = parseConfigFile(text, 'x.json')
    expect(config).toBeNull()
    expect(errorKey).toBe('configDiff.errors.emptyConfig')
  })

  it('parses a well-formed file, keeping only primitive parameter values', () => {
    const text = JSON.stringify({
      version: 1,
      timestamp: '2026-01-02T03:04:05.000Z',
      parameters: {
        target_speed_mps: 3.5,
        enable_path_smoothing: true,
        note: 'hand tuned',
        nested: { ignored: true },
      },
    })
    const { config, errorKey } = parseConfigFile(text, 'session-a.json')
    expect(errorKey).toBeNull()
    expect(config).not.toBeNull()
    expect(config).toMatchObject({
      source: 'file',
      label: 'session-a.json',
      timestamp: '2026-01-02T03:04:05.000Z',
    })
    // The non-primitive value is dropped; the three primitives survive.
    expect(config!.parameters).toEqual({
      target_speed_mps: 3.5,
      enable_path_smoothing: true,
      note: 'hand tuned',
    })
  })

  it('ignores a non-string timestamp (treated as absent)', () => {
    const text = JSON.stringify({ timestamp: 12345, parameters: { target_speed_mps: 1 } })
    const { config } = parseConfigFile(text, 'x.json')
    expect(config?.timestamp).toBeUndefined()
  })
})

describe('configDiff — buildCurrentConfig', () => {
  it('covers every catalog parameter, filling gaps with the catalog default', () => {
    const current = buildCurrentConfig(new Map([['target_speed_mps', 9.9]]))
    expect(current.source).toBe('current')
    // Provided value wins over the default…
    expect(current.parameters.target_speed_mps).toBe(9.9)
    // …and every other catalog entry falls back to its default.
    for (const spec of PARAMETER_CATALOG) {
      expect(current.parameters[spec.name]).toBeDefined()
    }
    expect(current.parameters.max_throttle).toBe(
      PARAMETER_CATALOG.find((s) => s.name === 'max_throttle')!.default,
    )
    expect(Object.keys(current.parameters)).toHaveLength(PARAMETER_CATALOG.length)
  })

  it('stamps the snapshot with an ISO timestamp', () => {
    const current = buildCurrentConfig(new Map())
    expect(current.timestamp).toBeDefined()
    expect(() => new Date(current.timestamp!).toISOString()).not.toThrow()
  })
})

describe('configDiff — configLabel', () => {
  it('translates the live snapshot label and passes file labels through verbatim', () => {
    const current = buildCurrentConfig(new Map())
    expect(configLabel(current, t)).toBe('T:configDiff.zone.currentLabel')
    expect(configLabel(fileConfig({}, 'my-run.json'), t)).toBe('my-run.json')
  })
})

describe('configDiff — diffConfigs', () => {
  it('returns an empty diff when either side is missing', () => {
    expect(diffConfigs(null, fileConfig({ a: 1 }))).toEqual([])
    expect(diffConfigs(fileConfig({ a: 1 }), null)).toEqual([])
  })

  it('classifies each row by status, treating 3 / "3" / "3.0" as equal', () => {
    const a = fileConfig({ target_speed_mps: 3, max_throttle: 0.3, ld_velocity_ratio: 2 })
    const b = fileConfig({ target_speed_mps: '3.0', max_throttle: 0.9, brake_kp: 0.5 })
    const rows = diffConfigs(a, b)
    const byName = new Map(rows.map((r) => [r.name, r]))

    expect(byName.get('target_speed_mps')!.status).toBe('same') // 3 vs "3.0"
    expect(byName.get('max_throttle')!.status).toBe('changed') // 0.3 vs 0.9
    expect(byName.get('ld_velocity_ratio')!.status).toBe('onlyA')
    expect(byName.get('brake_kp')!.status).toBe('onlyB')
  })

  it('normalises booleans so true compares against the string "true"', () => {
    const rows = diffConfigs(
      fileConfig({ enable_path_smoothing: true }),
      fileConfig({ enable_path_smoothing: 'true' }),
    )
    expect(rows[0].status).toBe('same')
  })

  it('orders rows by the catalog first, then unknown extras alphabetically', () => {
    const a = fileConfig({ zzz_extra: 1, max_throttle: 0.3, target_speed_mps: 3, aaa_extra: 1 })
    const b = fileConfig({ zzz_extra: 1, max_throttle: 0.3, target_speed_mps: 3, aaa_extra: 1 })
    const names = diffConfigs(a, b).map((r) => r.name)

    // Catalog members keep catalog order (target_speed_mps precedes max_throttle).
    expect(names.indexOf('target_speed_mps')).toBeLessThan(names.indexOf('max_throttle'))
    // Both catalog members precede any unknown extra.
    expect(names.indexOf('max_throttle')).toBeLessThan(names.indexOf('aaa_extra'))
    // Extras are sorted alphabetically among themselves.
    expect(names.indexOf('aaa_extra')).toBeLessThan(names.indexOf('zzz_extra'))
  })

  it('attaches the catalog description to known parameters only', () => {
    const rows = diffConfigs(
      fileConfig({ target_speed_mps: 1, custom_unknown: 1 }),
      fileConfig({ target_speed_mps: 1, custom_unknown: 1 }),
    )
    const byName = new Map(rows.map((r) => [r.name, r]))
    expect(byName.get('target_speed_mps')!.description).toBe('Target vehicle speed')
    expect(byName.get('custom_unknown')!.description).toBeUndefined()
  })
})

describe('configDiff — summarizeDiff', () => {
  it('tallies rows by status', () => {
    const a = fileConfig({ target_speed_mps: 3, max_throttle: 0.3, ld_velocity_ratio: 2 })
    const b = fileConfig({ target_speed_mps: 4, max_throttle: 0.3, brake_kp: 0.5 })
    const summary = summarizeDiff(diffConfigs(a, b))
    expect(summary).toEqual({ changed: 1, same: 1, onlyA: 1, onlyB: 1 })
  })
})
