import { useState, useEffect, useRef } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { openSession } from '../lib/zenoh-client'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface ZenohConnection {
  status: ConnectionStatus
  error: string | null
  session: Session | null
}

const CONNECTION_TIMEOUT_MS = 5000
const RETRY_DELAY_MS = 5000

export function useZenohConnection(routerUrl: string): ZenohConnection {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    cancelledRef.current = false
    let currentSession: Session | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let retryTimeoutId: ReturnType<typeof setTimeout> | null = null

    const connect = async () => {
      if (cancelledRef.current) return

      setStatus('connecting')
      setError(null)

      try {
        const connectionPromise = openSession(routerUrl)
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(new Error(`Connection timeout after ${CONNECTION_TIMEOUT_MS}ms`))
          }, CONNECTION_TIMEOUT_MS)
        })

        const newSession = await Promise.race([connectionPromise, timeoutPromise])

        if (timeoutId) {
          clearTimeout(timeoutId)
          timeoutId = null
        }

        currentSession = newSession

        if (!cancelledRef.current) {
          setSession(newSession)
          setStatus('connected')
          setError(null)
        } else {
          await newSession.close()
        }
      } catch (err) {
        if (timeoutId) {
          clearTimeout(timeoutId)
          timeoutId = null
        }

        if (!cancelledRef.current) {
          const message = err instanceof Error ? err.message : 'Connection failed'
          setError(message)
          setStatus('error')
          retryTimeoutId = setTimeout(() => connect(), RETRY_DELAY_MS)
        }
      }
    }

    connect()

    return () => {
      cancelledRef.current = true
      if (timeoutId) clearTimeout(timeoutId)
      if (retryTimeoutId) clearTimeout(retryTimeoutId)
      if (currentSession) {
        currentSession.close().catch(() => {})
      }
      setSession(null)
    }
  }, [routerUrl])

  return { status, error, session }
}
