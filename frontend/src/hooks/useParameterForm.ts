import { useCallback, useMemo, useRef, useState } from 'react'
import type { ParameterField } from '../lib/parameter-schema'
import type { Parameter, SetParametersResult } from '../lib/adapter-client'
import { PARAMETER_TYPE } from '../types/zenoh'
import { buildParameterFromField, validate } from '../lib/parameter-validation'

const ERR_SERVER_REJECTED = 'parameterEditor.errors.serverRejected'
const ERR_RESULT_LENGTH_MISMATCH = 'parameterEditor.errors.resultLengthMismatch'

export interface ParameterRowState {
  field: ParameterField
  raw: string | boolean
  value: number | boolean | null
  error: string | null
  errorParams: Record<string, string | number> | null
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
  loadFromServer: (parameters: Parameter[]) => void
  applyServerResults: (names: string[], results: SetParametersResult[]) => void
  resetToServer: () => void
  dirtyNames: () => string[]
  buildDirtyParameters: () => Parameter[]
  getServerRaw: (name: string) => string | boolean | undefined
}

function defaultRaw(field: ParameterField): string | boolean {
  if (field.kind === 'bool') return Boolean(field.defaultValue)
  return String(field.defaultValue)
}

function readWireRaw(parameter: Parameter, field: ParameterField): string | boolean {
  const v = parameter.value
  switch (v.type) {
    case PARAMETER_TYPE.BOOL:
      return Boolean(v.bool_value)
    case PARAMETER_TYPE.INTEGER:
      return String(v.integer_value)
    case PARAMETER_TYPE.DOUBLE:
      return String(v.double_value ?? 0)
    default:
      return defaultRaw(field)
  }
}

function buildRow(field: ParameterField, raw: string | boolean): ParameterRowState {
  const result = validate(field, raw)
  return {
    field,
    raw,
    value: result.ok ? result.value : null,
    error: result.ok ? null : result.error,
    errorParams: result.ok ? null : (result.params ?? null),
    serverError: null,
    dirty: false,
    touched: false,
  }
}

export function useParameterForm(fields: ParameterField[]): UseParameterFormResult {
  const order = useMemo(() => fields.map((f) => f.name), [fields])
  const fieldByName = useMemo(() => {
    const map: Record<string, ParameterField> = {}
    for (const f of fields) map[f.name] = f
    return map
  }, [fields])

  const [rows, setRows] = useState<Record<string, ParameterRowState>>(() => {
    const initial: Record<string, ParameterRowState> = {}
    for (const f of fields) initial[f.name] = buildRow(f, defaultRaw(f))
    return initial
  })

  const lastServerRaw = useRef<Record<string, string | boolean>>({})

  const setRaw = useCallback(
    (name: string, raw: string | boolean) => {
      const field = fieldByName[name]
      if (!field) return
      setRows((prev) => {
        const result = validate(field, raw)
        const snapshot = lastServerRaw.current[name]
        const dirty = snapshot === undefined ? true : raw !== snapshot
        const next: ParameterRowState = {
          field,
          raw,
          value: result.ok ? result.value : null,
          error: result.ok ? null : result.error,
          errorParams: result.ok ? null : (result.params ?? null),
          serverError: prev[name]?.serverError ?? null,
          dirty,
          touched: prev[name]?.touched ?? false,
        }
        return { ...prev, [name]: next }
      })
    },
    [fieldByName],
  )

  const markTouched = useCallback((name: string) => {
    setRows((prev) => {
      const row = prev[name]
      if (!row || row.touched) return prev
      return { ...prev, [name]: { ...row, touched: true } }
    })
  }, [])

  const validateAll = useCallback((): { allValid: boolean; firstErrorName: string | null } => {
    let firstErrorName: string | null = null
    for (const name of order) {
      const row = rows[name]
      if (row?.error) {
        firstErrorName = name
        break
      }
    }
    return { allValid: firstErrorName === null, firstErrorName }
  }, [order, rows])

  const loadFromServer = useCallback(
    (parameters: Parameter[]) => {
      const byName: Record<string, Parameter> = {}
      for (const p of parameters) byName[p.name] = p

      setRows((prev) => {
        const next: Record<string, ParameterRowState> = { ...prev }
        for (const name of order) {
          const field = fieldByName[name]
          const wire = byName[name]
          if (!field) continue
          if (!wire) {
            lastServerRaw.current[name] = defaultRaw(field)
            continue
          }
          const raw = readWireRaw(wire, field)
          lastServerRaw.current[name] = raw
          next[name] = buildRow(field, raw)
        }
        return next
      })
    },
    [order, fieldByName],
  )

  const applyServerResults = useCallback((names: string[], results: SetParametersResult[]) => {
    const lengthMismatch = results.length !== names.length
    if (lengthMismatch) {
      console.warn(
        '[useParameterForm] setParameters returned',
        results.length,
        'results for',
        names.length,
        'inputs',
      )
    }
    setRows((prev) => {
      const next: Record<string, ParameterRowState> = { ...prev }
      names.forEach((name, i) => {
        const row = prev[name]
        if (!row) return
        if (lengthMismatch) {
          next[name] = { ...row, serverError: ERR_RESULT_LENGTH_MISMATCH }
          return
        }
        const result = results[i]
        if (result.successful) {
          lastServerRaw.current[name] = row.raw
          next[name] = { ...row, serverError: null, dirty: false }
        } else {
          next[name] = {
            ...row,
            serverError: result.reason || ERR_SERVER_REJECTED,
          }
        }
      })
      return next
    })
  }, [])

  const resetToServer = useCallback(() => {
    setRows((prev) => {
      const next: Record<string, ParameterRowState> = { ...prev }
      for (const name of order) {
        const field = fieldByName[name]
        if (!field) continue
        const snapshot = lastServerRaw.current[name]
        const raw = snapshot ?? defaultRaw(field)
        next[name] = buildRow(field, raw)
      }
      return next
    })
  }, [order, fieldByName])

  const dirtyNames = useCallback((): string[] => {
    return order.filter((name) => rows[name]?.dirty)
  }, [order, rows])

  const getServerRaw = useCallback((name: string): string | boolean | undefined => {
    return lastServerRaw.current[name]
  }, [])

  const buildDirtyParameters = useCallback((): Parameter[] => {
    const result: Parameter[] = []
    for (const name of order) {
      const row = rows[name]
      if (!row?.dirty) continue
      if (row.error || row.value === null) return []
      result.push(buildParameterFromField(row.field, row.value))
    }
    return result
  }, [order, rows])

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
    buildDirtyParameters,
    getServerRaw,
  }
}
