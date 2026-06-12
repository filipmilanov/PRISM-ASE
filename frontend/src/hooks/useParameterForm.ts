import { useCallback, useMemo, useRef, useState } from 'react'
import {
  validateParam,
  type ParamSpec,
  type ParamState,
  type ParamEdit,
  type SetParamResult,
} from '../lib/parameterService'

// Editor-owned validation messages are stored as i18n keys; the views resolve
// them via localizeError(). Bound messages from validateParam stay verbatim.
const ERR_KEY_PREFIX = 'parameterEditor.errors.'
const ERR_REQUIRED = 'parameterEditor.errors.required'
const ERR_NOT_A_NUMBER = 'parameterEditor.errors.notANumber'
const ERR_RESULT_LENGTH_MISMATCH = 'parameterEditor.errors.resultLengthMismatch'
const ERR_SERVER_REJECTED = 'parameterEditor.errors.serverRejected'

/** Translate an error that is one of our i18n keys; pass others through unchanged. */
export function localizeError(error: string | null, t: (key: string) => string): string | null {
  if (!error) return null
  return error.startsWith(ERR_KEY_PREFIX) ? t(error) : error
}

export interface ParameterRowState {
  spec: ParamSpec
  raw: string | boolean
  value: number | boolean | null
  error: string | null
  serverError: string | null
  dirty: boolean
  touched: boolean
}

export interface UseParameterFormResult {
  rows: Record<string, ParameterRowState>
  order: string[]
  setRaw: (name: string, raw: string | boolean) => void
  markTouched: (name: string) => void
  validateAll: () => { allValid: boolean; firstErrorName: string | null }
  loadFromServer: (states: Map<string, ParamState>) => void
  applyServerResults: (names: string[], results: SetParamResult[]) => void
  resetToServer: () => void
  dirtyNames: () => string[]
  buildDirtyEdits: () => ParamEdit[]
  getServerValue: (name: string) => number | boolean | undefined
  /** Validate candidate raw values without committing; returns failing names. */
  validateCandidates: (candidates: Record<string, string | boolean>) => string[]
}

function rawOf(spec: ParamSpec, value: number | boolean): string | boolean {
  if (spec.rosType === 'bool') return Boolean(value)
  return String(value)
}

function defaultRaw(spec: ParamSpec): string | boolean {
  return rawOf(spec, spec.default)
}

/** Parse a raw form value into a typed value, or null when blank/invalid. */
function parseRaw(spec: ParamSpec, raw: string | boolean): number | boolean | null {
  if (spec.rosType === 'bool') return Boolean(raw)
  const str = typeof raw === 'string' ? raw.trim() : String(raw)
  if (str === '') return null
  const num = Number(str)
  return Number.isNaN(num) ? null : num
}

function computeError(
  spec: ParamSpec,
  raw: string | boolean,
  value: number | boolean | null,
  currentValues: Map<string, number | boolean>,
): string | null {
  if (spec.rosType === 'bool') return null
  if (typeof raw === 'string' && raw.trim() === '') return ERR_REQUIRED
  if (value === null || typeof value !== 'number') return ERR_NOT_A_NUMBER
  return validateParam(spec, value, currentValues)
}

interface BuildContext {
  serverValues: Map<string, number | boolean>
  prev?: Record<string, ParameterRowState>
}

function buildRows(
  specs: ParamSpec[],
  rawByName: Record<string, string | boolean>,
  ctx: BuildContext,
): Record<string, ParameterRowState> {
  const parsed = new Map<string, number | boolean | null>()
  for (const spec of specs) parsed.set(spec.name, parseRaw(spec, rawByName[spec.name]))

  // Resolve the "current" value of every parameter so cross-parameter bounds
  // (e.g. min/max lookahead) validate against in-progress edits.
  const currentValues = new Map<string, number | boolean>()
  for (const spec of specs) {
    const p = parsed.get(spec.name)
    if (p !== null && p !== undefined) currentValues.set(spec.name, p)
    else if (ctx.serverValues.has(spec.name))
      currentValues.set(spec.name, ctx.serverValues.get(spec.name)!)
    else currentValues.set(spec.name, spec.default)
  }

  const rows: Record<string, ParameterRowState> = {}
  for (const spec of specs) {
    const raw = rawByName[spec.name]
    const value = parsed.get(spec.name) ?? null
    const serverRaw = ctx.serverValues.has(spec.name)
      ? rawOf(spec, ctx.serverValues.get(spec.name)!)
      : defaultRaw(spec)
    rows[spec.name] = {
      spec,
      raw,
      value,
      error: computeError(spec, raw, value, currentValues),
      serverError: ctx.prev?.[spec.name]?.serverError ?? null,
      dirty: raw !== serverRaw,
      touched: ctx.prev?.[spec.name]?.touched ?? false,
    }
  }
  return rows
}

export function useParameterForm(specs: ParamSpec[]): UseParameterFormResult {
  const order = useMemo(() => specs.map((s) => s.name), [specs])
  const serverValues = useRef<Map<string, number | boolean>>(new Map())

  const [rows, setRows] = useState<Record<string, ParameterRowState>>(() => {
    const rawByName: Record<string, string | boolean> = {}
    for (const spec of specs) rawByName[spec.name] = defaultRaw(spec)
    return buildRows(specs, rawByName, { serverValues: new Map() })
  })

  const rawSnapshot = useCallback(
    (source: Record<string, ParameterRowState>): Record<string, string | boolean> => {
      const rawByName: Record<string, string | boolean> = {}
      for (const name of order) rawByName[name] = source[name].raw
      return rawByName
    },
    [order],
  )

  const setRaw = useCallback(
    (name: string, raw: string | boolean) => {
      setRows((prev) => {
        if (!prev[name]) return prev
        const rawByName = rawSnapshot(prev)
        rawByName[name] = raw
        return buildRows(specs, rawByName, { serverValues: serverValues.current, prev })
      })
    },
    [specs, rawSnapshot],
  )

  const markTouched = useCallback((name: string) => {
    setRows((prev) => {
      const row = prev[name]
      if (!row || row.touched) return prev
      return { ...prev, [name]: { ...row, touched: true } }
    })
  }, [])

  const validateAll = useCallback((): { allValid: boolean; firstErrorName: string | null } => {
    for (const name of order) {
      if (rows[name]?.error) return { allValid: false, firstErrorName: name }
    }
    return { allValid: true, firstErrorName: null }
  }, [order, rows])

  const loadFromServer = useCallback(
    (states: Map<string, ParamState>) => {
      const sv = new Map<string, number | boolean>()
      // int64 params arrive as BigInt; coerce to a plain number so formatting
      // (.toFixed, etc.) and comparisons work uniformly.
      for (const [name, state] of states)
        sv.set(name, typeof state.value === 'boolean' ? state.value : Number(state.value))
      serverValues.current = sv
      const rawByName: Record<string, string | boolean> = {}
      for (const spec of specs) {
        rawByName[spec.name] = sv.has(spec.name)
          ? rawOf(spec, sv.get(spec.name)!)
          : defaultRaw(spec)
      }
      setRows(buildRows(specs, rawByName, { serverValues: sv }))
    },
    [specs],
  )

  const resetToServer = useCallback(() => {
    const sv = serverValues.current
    const rawByName: Record<string, string | boolean> = {}
    for (const spec of specs) {
      rawByName[spec.name] = sv.has(spec.name) ? rawOf(spec, sv.get(spec.name)!) : defaultRaw(spec)
    }
    setRows(buildRows(specs, rawByName, { serverValues: sv }))
  }, [specs])

  const applyServerResults = useCallback(
    (names: string[], results: SetParamResult[]) => {
      const mismatch = results.length !== names.length
      setRows((prev) => {
        const rawByName = rawSnapshot(prev)
        if (!mismatch) {
          // Promote successfully-applied edits to the new server snapshot and
          // normalise their raw text so the row is no longer marked dirty.
          names.forEach((name, i) => {
            const row = prev[name]
            if (!row || !results[i].successful || row.value === null) return
            serverValues.current.set(name, row.value)
            rawByName[name] = rawOf(row.spec, row.value)
          })
        }
        const rebuilt = buildRows(specs, rawByName, { serverValues: serverValues.current, prev })
        names.forEach((name, i) => {
          if (!rebuilt[name]) return
          if (mismatch) rebuilt[name].serverError = ERR_RESULT_LENGTH_MISMATCH
          else if (!results[i].successful)
            rebuilt[name].serverError = results[i].reason || ERR_SERVER_REJECTED
          else rebuilt[name].serverError = null
        })
        return rebuilt
      })
    },
    [specs, rawSnapshot],
  )

  const dirtyNames = useCallback((): string[] => {
    return order.filter((name) => rows[name]?.dirty)
  }, [order, rows])

  const getServerValue = useCallback((name: string): number | boolean | undefined => {
    return serverValues.current.get(name)
  }, [])

  const buildDirtyEdits = useCallback((): ParamEdit[] => {
    const edits: ParamEdit[] = []
    for (const name of order) {
      const row = rows[name]
      if (!row?.dirty) continue
      if (row.error || row.value === null) return []
      edits.push({ spec: row.spec, value: row.value })
    }
    return edits
  }, [order, rows])

  // Dry-run validation for a candidate set (e.g. an import) without mutating
  // form state. Returns the names of candidates that would fail validation,
  // evaluated against current values so cross-parameter bounds are respected.
  const validateCandidates = useCallback(
    (candidates: Record<string, string | boolean>): string[] => {
      const rawByName: Record<string, string | boolean> = {}
      for (const name of order) rawByName[name] = rows[name].raw
      const candidateNames: string[] = []
      for (const [name, raw] of Object.entries(candidates)) {
        if (rawByName[name] === undefined) continue
        rawByName[name] = raw
        candidateNames.push(name)
      }
      const candidateRows = buildRows(specs, rawByName, { serverValues: serverValues.current })
      return candidateNames.filter((name) => candidateRows[name].error)
    },
    [order, rows, specs],
  )

  return {
    rows,
    order,
    setRaw,
    markTouched,
    validateAll,
    loadFromServer,
    applyServerResults,
    resetToServer,
    dirtyNames,
    buildDirtyEdits,
    getServerValue,
    validateCandidates,
  }
}
