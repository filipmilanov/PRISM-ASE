import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useZenohConnection } from '../hooks/useZenohConnection'
import { loadBrowserContract } from '../zenoh/browserContract'
import type { ProtocolContract } from '../zenoh/protocol'
import { subscribeSimStatus, type SimStatus } from '../lib/simControl'
import { createSubscriptionScope } from '../lib/zenoh-subscription'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { initCdrWorker, terminateCdrWorker } from '../lib/cdr-worker-client'
import { SimStatusContext, ZenohSessionContext, type ZenohSessionState } from './useZenohSession'

export function ZenohSessionProvider({
  children,
  routerUrl: initialRouterUrl,
}: {
  children: ReactNode
  routerUrl: string
}) {
  const [routerUrl, setRouterUrl] = useState(initialRouterUrl)
  const [connectRequested, setConnectRequested] = useState(true)
  const [connectAttempt, setConnectAttempt] = useState(0)
  const connection = useZenohConnection(routerUrl, connectRequested, true, connectAttempt)
  // Separate session for service calls; avoids head-of-line blocking behind streaming data.
  const controlConnection = useZenohConnection(routerUrl, connectRequested, true, connectAttempt)
  const [contract, setContract] = useState<ProtocolContract | null>(null)
  const [resetGeneration, setResetGeneration] = useState(0)
  const incrementResetGeneration = useCallback(() => setResetGeneration((g) => g + 1), [])
  const [simStatus, setSimStatus] = useState<SimStatus | null>(null)
  const lastStatusRef = useRef<SimStatus | null>(null)

  useEffect(() => {
    loadBrowserContract().then(setContract).catch(console.error)
  }, [])

  // Initialise the CDR deserialization worker once per provider instance.
  useEffect(() => {
    initCdrWorker()
    return () => terminateCdrWorker()
  }, [])

  // Subscribe to /fsds/prism/status to track simulation paused/running state.
  useEffect(() => {
    if (!connection.session || !contract) return

    const statusKeyExpr = contractKeyExprs(contract)?.simStatus
    if (!statusKeyExpr) return

    let cancelled = false
    const scope = createSubscriptionScope(connection.session, 'sim-status')

    void subscribeSimStatus(scope, statusKeyExpr, (status) => {
      if (cancelled) return
      const prev = lastStatusRef.current
      if (prev && prev.connected === status.connected && prev.paused === status.paused) return
      lastStatusRef.current = status
      setSimStatus(status)
    }).catch((error: unknown) => {
      if (cancelled) return
      const message = error instanceof Error ? error.message : String(error)
      console.error('[sim-status] Subscription failed:', message)
      lastStatusRef.current = { connected: false, paused: null }
      setSimStatus(lastStatusRef.current)
    })

    return () => {
      cancelled = true
      scope.deactivate()
    }
  }, [connection.session, contract])

  const handleSetRouterUrl = useCallback((url: string) => {
    if (url && url.length > 0) {
      setRouterUrl(url)
      setConnectRequested(true)
      setConnectAttempt((attempt) => attempt + 1)
    }
  }, [])

  const value: ZenohSessionState = useMemo(
    () => ({
      status: connection.status,
      error: connection.error,
      controlStatus: controlConnection.status,
      controlError: controlConnection.error,
      routerUrl: connection.routerUrl,
      setRouterUrl: handleSetRouterUrl,
      session: connection.session,
      controlSession: controlConnection.session,
      contract,
      resetGeneration,
      incrementResetGeneration,
    }),
    [
      connection.status,
      connection.error,
      controlConnection.status,
      controlConnection.error,
      connection.routerUrl,
      handleSetRouterUrl,
      connection.session,
      controlConnection.session,
      contract,
      resetGeneration,
      incrementResetGeneration,
    ],
  )

  return (
    <ZenohSessionContext.Provider value={value}>
      <SimStatusContext.Provider value={simStatus}>{children}</SimStatusContext.Provider>
    </ZenohSessionContext.Provider>
  )
}
