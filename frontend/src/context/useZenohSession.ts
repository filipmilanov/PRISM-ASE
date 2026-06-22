import { createContext, useContext } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import type { ConnectionStatus } from '../hooks/useZenohConnection'
import type { SimStatus } from '../lib/simControl'
import type { ProtocolContract } from '../zenoh/protocol'

export interface ZenohSessionState {
  status: ConnectionStatus
  error: string | null
  controlStatus: ConnectionStatus
  controlError: string | null
  routerUrl: string
  setRouterUrl: (url: string) => void
  session: Session | null
  /** Dedicated session for service calls (separate TCP connection). */
  controlSession: Session | null
  contract: ProtocolContract | null
  /** Incremented each time the simulation is reset. Consumers watch this to clear derived state. */
  resetGeneration: number
  incrementResetGeneration: () => void
}

export const ZenohSessionContext = createContext<ZenohSessionState | null>(null)

export function useZenohSession(): ZenohSessionState {
  const ctx = useContext(ZenohSessionContext)
  if (!ctx) {
    throw new Error('useZenohSession must be used within a ZenohSessionProvider')
  }
  return ctx
}

// Separate context for simulation status so the 1 s status-topic updates
// only re-render components that actually display the paused/running state.
export const SimStatusContext = createContext<SimStatus | null>(null)

export function useSimStatus(): SimStatus | null {
  return useContext(SimStatusContext)
}
