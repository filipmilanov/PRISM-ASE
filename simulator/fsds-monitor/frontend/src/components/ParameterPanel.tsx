import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import {
  PARAMETER_CATALOG,
  catalogByName,
  validateParam,
  fetchAllParameters,
  setParameter,
  subscribeParameterEvents,
  type ParamSpec,
  type ParamState,
} from '../lib/parameters'

interface Props {
  session: Session | null
  connected: boolean
}

function formatAge(updatedAt: number | null): string {
  if (updatedAt === null) return '—'
  const age = Math.max(0, Date.now() / 1000 - updatedAt)
  if (age < 60) return `${age.toFixed(0)}s ago`
  if (age < 3600) return `${(age / 60).toFixed(0)}m ago`
  return `${(age / 3600).toFixed(1)}h ago`
}

export function ParameterPanel({ session, connected }: Props) {
  const cat = useMemo(() => catalogByName(), [])
  const [paramStates, setParamStates] = useState<Map<string, ParamState>>(new Map())
  const [editing, setEditing] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Fetch initial parameter values
  useEffect(() => {
    if (!session || !connected) return
    let cancelled = false
    setBusy(true)
    fetchAllParameters(session)
      .then(states => {
        if (!cancelled) {
          setParamStates(states)
          setStatusMsg(null)
        }
      })
      .catch(err => {
        if (!cancelled) {
          setStatusMsg({ type: 'error', text: `Failed to fetch parameters: ${err.message}` })
        }
      })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [session, connected])

  // Subscribe to parameter events for live updates
  useEffect(() => {
    if (!session || !connected) return
    let unsubscribe: (() => void) | null = null
    subscribeParameterEvents(session, (updates) => {
      setParamStates(prev => {
        const next = new Map(prev)
        for (const [name, state] of updates) next.set(name, state)
        return next
      })
    }).then(fn => { unsubscribe = fn }).catch(() => {})
    return () => { unsubscribe?.() }
  }, [session, connected])

  // Periodic re-render for "Xs ago" timestamps
  useEffect(() => {
    intervalRef.current = setInterval(() => {
      // Force re-render to update age displays
      setParamStates(prev => new Map(prev))
    }, 5000)
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [])

  const currentValues = useMemo(() => {
    const m = new Map<string, number | boolean>()
    for (const spec of PARAMETER_CATALOG) {
      const state = paramStates.get(spec.name)
      m.set(spec.name, state?.value ?? spec.default)
    }
    return m
  }, [paramStates])

  const startEdit = useCallback((name: string) => {
    const state = paramStates.get(name)
    const spec = cat.get(name)
    if (!spec) return
    const val = state?.value ?? spec.default
    setEditing(name)
    setEditValue(String(val))
    setError(null)
  }, [paramStates, cat])

  const cancelEdit = useCallback(() => {
    setEditing(null)
    setEditValue('')
    setError(null)
  }, [])

  const commitEdit = useCallback(async () => {
    if (!session || !editing) return
    const spec = cat.get(editing)
    if (!spec) return

    let value: number | boolean
    if (spec.rosType === 'bool') {
      value = editValue === 'true'
    } else {
      value = Number(editValue)
    }

    const err = validateParam(spec, value, currentValues)
    if (err) {
      setError(err)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const result = await setParameter(session, spec, value)
      if (result.successful) {
        setParamStates(prev => {
          const next = new Map(prev)
          next.set(editing, { value, updatedAt: Date.now() / 1000 })
          return next
        })
        setStatusMsg({ type: 'success', text: `${editing} updated` })
      } else {
        setError(result.reason || 'Update failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'RPC failed')
    } finally {
      setBusy(false)
      if (!error) {
        setEditing(null)
        setEditValue('')
      }
    }
  }, [session, editing, editValue, cat, currentValues, error])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') commitEdit()
    if (e.key === 'Escape') cancelEdit()
  }, [commitEdit, cancelEdit])

  const toggleBool = useCallback(async (spec: ParamSpec) => {
    if (!session) return
    const current = (currentValues.get(spec.name) as boolean) ?? (spec.default as boolean)
    const value = !current
    setBusy(true)
    setError(null)
    try {
      const result = await setParameter(session, spec, value)
      if (result.successful) {
        setParamStates(prev => {
          const next = new Map(prev)
          next.set(spec.name, { value, updatedAt: Date.now() / 1000 })
          return next
        })
      }
    } catch {
      // ignore
    } finally {
      setBusy(false)
    }
  }, [session, currentValues])

  if (!connected) {
    return (
      <section className="param-panel">
        <h2>Tunable Parameters</h2>
        <p className="param-unavailable">Zenoh disconnected — parameter control unavailable.</p>
      </section>
    )
  }

  return (
    <section className="param-panel">
      <div className="param-header">
        <h2>Tunable Parameters</h2>
        <span className="param-count">{PARAMETER_CATALOG.length} params</span>
        {busy && <span className="param-busy">...</span>}
        {statusMsg && (
          <span className={`param-status ${statusMsg.type}`}>{statusMsg.text}</span>
        )}
      </div>

      <div className="param-table-wrap">
        <table className="param-table">
          <thead>
            <tr>
              <th>Parameter</th>
              <th>Value</th>
              <th>Type</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {PARAMETER_CATALOG.map(spec => {
              const state = paramStates.get(spec.name)
              const val = state?.value ?? spec.default
              const isEditing = editing === spec.name
              const isBool = spec.rosType === 'bool'

              return (
                <tr key={spec.name} className="param-row" title={spec.description}>
                  <td className="param-name">{spec.name}</td>
                  <td className="param-value">
                    {isBool ? (
                      <button
                        className={`param-bool ${val ? 'on' : 'off'}`}
                        onClick={() => toggleBool(spec)}
                        disabled={busy}
                      >
                        {val ? 'true' : 'false'}
                      </button>
                    ) : isEditing ? (
                      <span className="param-edit-wrap">
                        <input
                          className={`param-input ${error ? 'param-input-error' : ''}`}
                          type="number"
                          value={editValue}
                          onChange={e => setEditValue(e.target.value)}
                          onKeyDown={handleKeyDown}
                          onBlur={commitEdit}
                          step={spec.rosType === 'int' ? 1 : 'any'}
                          autoFocus
                        />
                        {error && <span className="param-error">{error}</span>}
                      </span>
                    ) : (
                      <span
                        className="param-val-text"
                        onClick={() => startEdit(spec.name)}
                        title="Click to edit"
                      >
                        {typeof val === 'number' ? val : String(val)}
                      </span>
                    )}
                  </td>
                  <td className="param-type">{spec.rosType}</td>
                  <td className="param-updated">{formatAge(state?.updatedAt ?? null)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
