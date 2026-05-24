import { useZenohConnection } from '../hooks/useZenohConnection'
import { ParameterForm } from './zenoh-browser-connection/ParameterForm'

const ZENOH_ROUTER_URL = import.meta.env.VITE_ZENOH_ROUTER_URL || 'ws://localhost:10000'

/**
 * ZenohBrowserConnectionPrototype - FR-08 Zenoh-TS Browser Connection Prototype
 */
export function ZenohBrowserConnectionPrototype() {
  const connection = useZenohConnection(ZENOH_ROUTER_URL)

  return (
    <ParameterForm
      connected={connection.status === 'connected'}
      routerUrl={connection.routerUrl}
      session={connection.session}
    />
  )
}
