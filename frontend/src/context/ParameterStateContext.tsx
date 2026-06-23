import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { useZenohSession } from './useZenohSession'
import {
  fetchAllParameters,
  setParameter,
  subscribeParameterEvents,
  type ParamState,
  type ParamSpec,
} from '../lib/parameterService'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { createSubscriptionScope } from '../lib/zenoh-subscription'

// ---------------------------------------------------------------------------
// Context shape
// ---------------------------------------------------------------------------

export interface ParameterStateContextValue {
  paramStates: Map<string, ParamState>
  busy: boolean
  statusMsg: { type: 'success' | 'error'; text: string } | null
  connected: boolean
  session: Session | null
  /** Commit an edit and return an error string on failure, or null on success. */
  commitEdit: (name: string, spec: ParamSpec, value: number | boolean) => Promise<string | null>
  refreshParams: () => Promise<void>
  clearStatus: () => void
}

const ParameterStateContext = createContext<ParameterStateContextValue | null>(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useParameterState(): ParameterStateContextValue {
  const ctx = useContext(ParameterStateContext)
  if (!ctx) {
    throw new Error('useParameterState must be used within a ParameterStateProvider')
  }
  return ctx
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parameterKeyExprs(contract: Parameters<typeof contractKeyExprs>[0]) {
  const all = contractKeyExprs(contract)
  if (!all) return null
  return {
    getParameters: all.getParameters,
    setParameters: all.setParameters,
    parameterEvents: all.parameterEvents,
  }
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function ParameterStateProvider({ children }: { children: React.ReactNode }) {
  const { status, session, contract, controlSession, controlStatus } = useZenohSession()
  const connected = status === 'connected'
  const serviceSession = controlStatus === 'connected' ? controlSession : null
  const keyExprs = useMemo(() => parameterKeyExprs(contract), [contract])

  const [paramStates, setParamStates] = useState<Map<string, ParamState>>(new Map())
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const clearStatus = useCallback(() => setStatusMsg(null), [])

  // ------------------------------------------------------------------
  // Fetch initial parameter values
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!serviceSession || !connected || !keyExprs) return
    let cancelled = false
    setBusy(true)
    fetchAllParameters(serviceSession, keyExprs)
      .then((states) => {
        if (!cancelled) {
          setParamStates(states)
          setStatusMsg(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Unknown error'
          setStatusMsg({ type: 'error', text: `Failed to fetch parameters: ${message}` })
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [serviceSession, connected, keyExprs])

  // ------------------------------------------------------------------
  // Subscribe to parameter events for live updates
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!session || !connected || !keyExprs) return
    const scope = createSubscriptionScope(session, 'parameter-state')

    void subscribeParameterEvents(scope, keyExprs.parameterEvents, (updates) => {
      setParamStates((prev) => {
        const next = new Map(prev)
        for (const [name, state] of updates) next.set(name, state)
        return next
      })
    }).catch(() => {})

    return () => {
      scope.deactivate()
    }
  }, [session, connected, keyExprs])

  // ------------------------------------------------------------------
  // Actions
  // ------------------------------------------------------------------

  const commitEdit = useCallback(
    async (name: string, spec: ParamSpec, value: number | boolean): Promise<string | null> => {
      if (!serviceSession || !keyExprs) return 'Not connected'

      try {
        const result = await setParameter(serviceSession, keyExprs, spec, value)
        if (result.successful) {
          setParamStates((prev) => {
            const next = new Map(prev)
            next.set(name, { value, updatedAt: Date.now() / 1000 })
            return next
          })
          setStatusMsg({ type: 'success', text: `${name} updated` })
          return null
        }
        return result.reason || 'Update failed'
      } catch (err) {
        return err instanceof Error ? err.message : 'RPC failed'
      }
    },
    [serviceSession, keyExprs],
  )

  const refreshParams = useCallback(async () => {
    if (!serviceSession || !keyExprs) return
    setBusy(true)
    setStatusMsg(null)
    try {
      const states = await fetchAllParameters(serviceSession, keyExprs)
      setParamStates(states)
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Failed to fetch parameters: ${err instanceof Error ? err.message : 'RPC failed'}`,
      })
    } finally {
      setBusy(false)
    }
  }, [serviceSession, keyExprs])

  // ------------------------------------------------------------------
  // Context value
  // ------------------------------------------------------------------

  const value = useMemo<ParameterStateContextValue>(
    () => ({
      paramStates,
      busy,
      statusMsg,
      connected,
      session,
      commitEdit,
      refreshParams,
      clearStatus,
    }),
    [paramStates, busy, statusMsg, connected, session, commitEdit, refreshParams, clearStatus],
  )

  return <ParameterStateContext.Provider value={value}>{children}</ParameterStateContext.Provider>
}
