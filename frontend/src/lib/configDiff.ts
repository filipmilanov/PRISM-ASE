/**
 * Helpers for the configuration diff view: parsing exported parameter-editor
 * configuration files and computing a field-by-field comparison between two
 * configurations. The file shape mirrors what the parameter tuning page's
 * "Export" action produces:
 *
 *   { version: 1, timestamp: ISOString, parameters: { name: value, ... } }
 */

import type { TFunction } from 'i18next'
import { PARAMETER_CATALOG, catalogByName } from './parameterCatalog'

export type ConfigValue = string | number | boolean

export type ConfigSource = 'file' | 'current'

export interface LoadedConfig {
  /** Where the configuration came from. */
  source: ConfigSource
  /** Human-readable label (file name, or "Current parameters"). */
  label: string
  /** ISO timestamp embedded in the file, when present. */
  timestamp?: string
  /** Raw parameter values keyed by parameter name. */
  parameters: Record<string, ConfigValue>
}

export interface ParseResult {
  config: LoadedConfig | null
  /** i18n key describing why parsing failed, or null on success. */
  errorKey: string | null
}

/**
 * Parse the text content of an exported configuration file. Returns either a
 * loaded config or an i18n error key (kept generic so the page owns the copy).
 */
export function parseConfigFile(text: string, fileName: string): ParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { config: null, errorKey: 'configDiff.errors.parseFailed' }
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('parameters' in parsed) ||
    typeof (parsed as { parameters: unknown }).parameters !== 'object' ||
    (parsed as { parameters: unknown }).parameters === null ||
    Array.isArray((parsed as { parameters: unknown }).parameters)
  ) {
    return { config: null, errorKey: 'configDiff.errors.invalidFile' }
  }

  const rawParams = (parsed as { parameters: Record<string, unknown> }).parameters
  const parameters: Record<string, ConfigValue> = {}
  for (const [name, value] of Object.entries(rawParams)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      parameters[name] = value
    }
  }

  if (Object.keys(parameters).length === 0) {
    return { config: null, errorKey: 'configDiff.errors.emptyConfig' }
  }

  const timestamp = (parsed as { timestamp?: unknown }).timestamp
  return {
    config: {
      source: 'file',
      label: fileName,
      timestamp: typeof timestamp === 'string' ? timestamp : undefined,
      parameters,
    },
    errorKey: null,
  }
}

/**
 * Build a configuration snapshot from the live parameter values currently held
 * in the editor state. Missing values fall back to the catalog default so the
 * snapshot always covers every known parameter.
 */
export function buildCurrentConfig(currentValues: Map<string, ConfigValue>): LoadedConfig {
  const parameters: Record<string, ConfigValue> = {}
  for (const spec of PARAMETER_CATALOG) {
    const value = currentValues.get(spec.name)
    parameters[spec.name] = value ?? spec.default
  }
  return {
    // The display label is resolved live via configLabel(); the 'current'
    // source is what identifies this snapshot, not a stored string.
    source: 'current',
    label: '',
    timestamp: new Date().toISOString(),
    parameters,
  }
}

/**
 * Display label for a config. The "current parameters" snapshot is translated
 * live (rather than baked in at capture time) so it follows language changes.
 */
export function configLabel(config: LoadedConfig, t: TFunction): string {
  return config.source === 'current' ? t('configDiff.zone.currentLabel') : config.label
}

export type DiffStatus = 'same' | 'changed' | 'onlyA' | 'onlyB'

export interface DiffRow {
  name: string
  description?: string
  valueA: ConfigValue | undefined
  valueB: ConfigValue | undefined
  status: DiffStatus
}

export interface DiffSummary {
  changed: number
  onlyA: number
  onlyB: number
  same: number
}

/** Normalize a value to a canonical string so 3, "3", and "3.0" compare equal. */
function normalize(value: ConfigValue | undefined): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  const num = Number(value)
  if (value !== '' && !Number.isNaN(num)) return String(num)
  return String(value)
}

/**
 * Compute the per-parameter diff between two configurations. Rows are ordered
 * by the catalog first, then any extra (unknown) parameters alphabetically.
 */
export function diffConfigs(a: LoadedConfig | null, b: LoadedConfig | null): DiffRow[] {
  if (!a || !b) return []

  const cat = catalogByName()
  const seen = new Set<string>()
  const orderedNames: string[] = []

  for (const spec of PARAMETER_CATALOG) {
    if (spec.name in a.parameters || spec.name in b.parameters) {
      orderedNames.push(spec.name)
      seen.add(spec.name)
    }
  }

  const extras = new Set<string>()
  for (const name of [...Object.keys(a.parameters), ...Object.keys(b.parameters)]) {
    if (!seen.has(name)) extras.add(name)
  }
  orderedNames.push(...[...extras].sort())

  return orderedNames.map((name) => {
    const hasA = name in a.parameters
    const hasB = name in b.parameters
    const valueA = hasA ? a.parameters[name] : undefined
    const valueB = hasB ? b.parameters[name] : undefined

    let status: DiffStatus
    if (!hasA) status = 'onlyB'
    else if (!hasB) status = 'onlyA'
    else status = normalize(valueA) === normalize(valueB) ? 'same' : 'changed'

    return {
      name,
      description: cat.get(name)?.description,
      valueA,
      valueB,
      status,
    }
  })
}

export function summarizeDiff(rows: DiffRow[]): DiffSummary {
  const summary: DiffSummary = { changed: 0, onlyA: 0, onlyB: 0, same: 0 }
  for (const row of rows) summary[row.status]++
  return summary
}
