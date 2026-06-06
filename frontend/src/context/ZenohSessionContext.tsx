import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useZenohConnection } from '../hooks/useZenohConnection'
import { loadBrowserContract } from '../zenoh/browserContract'
import type { ProtocolContract } from '../zenoh/protocol'
import { subscribeSimStatus, type SimStatus } from '../lib/simControl'
import { contractKeyExprs } from '../lib/contractKeyExprs'
import { SimStatusContext, ZenohSessionContext, type ZenohSessionState } from './useZenohSession'

export function ZenohSessionProvider({
  children,
  routerUrl: initialRouterUrl,
}: {
  children: ReactNode
  routerUrl: string
}) {
  const [routerUrl, setRouterUrl] = useState(initialRouterUrl)
  const connection = useZenohConnection(routerUrl)
  const [contract, setContract] = useState<ProtocolContract | null>(null)
  const [simStatus, setSimStatus] = useState<SimStatus | null>(null)
  const lastStatusRef = useRef<SimStatus | null>(null)

  useEffect(() => {
    loadBrowserContract().then(setContract).catch(console.error)
  }, [])

  // Subscribe to /fsds/prism/status to track simulation paused/running state.
  useEffect(() => {
    if (!connection.session || !contract) return

    const statusKeyExpr = contractKeyExprs(contract)?.simStatus
    if (!statusKeyExpr) return

    let cancelled = false
    let unsub: (() => Promise<void>) | null = null

    subscribeSimStatus(connection.session, statusKeyExpr, (status) => {
      if (cancelled) return
      const prev = lastStatusRef.current
      if (prev && prev.connected === status.connected && prev.paused === status.paused) return
      lastStatusRef.current = status
      setSimStatus(status)
    })
      .then((sub) => {
        if (!cancelled) unsub = () => sub.unsubscribe()
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const message = error instanceof Error ? error.message : String(error)
        console.error('[sim-status] Subscription failed:', message)
        lastStatusRef.current = { connected: false, paused: null }
        setSimStatus(lastStatusRef.current)
      })

    return () => {
      cancelled = true
      if (unsub) unsub()
    }
  }, [connection.session, contract])

  const handleSetRouterUrl = useCallback((url: string) => {
    if (url && url.length > 0) {
      setRouterUrl(url)
    }
  }, [])

  const value: ZenohSessionState = useMemo(
    () => ({
      status: connection.status,
      error: connection.error,
      routerUrl: connection.routerUrl,
      setRouterUrl: handleSetRouterUrl,
      session: connection.session,
      contract,
    }),
    [
      connection.status,
      connection.error,
      connection.routerUrl,
      handleSetRouterUrl,
      connection.session,
      contract,
    ],
  )

  return (
    <ZenohSessionContext.Provider value={value}>
      <SimStatusContext.Provider value={simStatus}>{children}</SimStatusContext.Provider>
    </ZenohSessionContext.Provider>
  )
}
