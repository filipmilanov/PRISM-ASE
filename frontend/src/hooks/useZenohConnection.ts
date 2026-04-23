import { useState, useEffect } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { openSession } from '../lib/zenoh-client'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface ZenohConnection {
  status: ConnectionStatus
  error: string | null
  routerUrl: string
  session: Session | null
}

const CONNECTION_TIMEOUT_MS = 5000 // 5 seconds
const RETRY_DELAY_MS = 5000 // Retry every 5 seconds
const HEALTH_CHECK_INTERVAL_MS = 10000 // Health check every 10 seconds

export function useZenohConnection(routerUrl: string): ZenohConnection {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)

  useEffect(() => {
    let cancelled = false
    let currentSession: Session | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let retryTimeoutId: ReturnType<typeof setTimeout> | null = null
    let healthCheckIntervalId: ReturnType<typeof setInterval> | null = null

    const connect = async () => {
      if (cancelled) return

      setStatus('connecting')
      setError(null)

      try {
        console.info('[zenoh] Connecting to', routerUrl)

        // Race between connection and timeout
        const connectionPromise = openSession(routerUrl)
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(new Error(`Connection timeout after ${CONNECTION_TIMEOUT_MS}ms`))
          }, CONNECTION_TIMEOUT_MS)
        })

        const newSession = await Promise.race([connectionPromise, timeoutPromise])

        // Clear timeout if connection succeeded
        if (timeoutId) {
          clearTimeout(timeoutId)
          timeoutId = null
        }

        currentSession = newSession

        if (!cancelled) {
          setSession(newSession)
          setStatus('connected')
          setError(null)
          console.info('[zenoh] Connected successfully')

          // Start health check
          healthCheckIntervalId = setInterval(async () => {
            try {
              // Try a simple get operation as health check
              await newSession.get('/__zenoh_health_check__')
              // If we get here without error, connection is still alive
            } catch (err) {
              console.error('[zenoh] Health check failed:', err)
              if (!cancelled) {
                const message = 'Connection lost - attempting to reconnect'
                setError(message)
                setStatus('error')
                // Clear interval and trigger reconnect
                if (healthCheckIntervalId) {
                  clearInterval(healthCheckIntervalId)
                  healthCheckIntervalId = null
                }
                retryTimeoutId = setTimeout(() => {
                  connect()
                }, RETRY_DELAY_MS)
              }
            }
          }, HEALTH_CHECK_INTERVAL_MS)
        } else {
          await newSession.close()
        }
      } catch (err) {
        if (timeoutId) {
          clearTimeout(timeoutId)
          timeoutId = null
        }

        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Connection failed'
          console.error('[zenoh] Connection failed:', message)
          setError(message)
          setStatus('error')

          // Schedule retry
          console.info(`[zenoh] Retrying connection in ${RETRY_DELAY_MS / 1000}s...`)
          retryTimeoutId = setTimeout(() => {
            connect()
          }, RETRY_DELAY_MS)
        }
      }
    }

    connect()

    return () => {
      cancelled = true
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      if (retryTimeoutId) {
        clearTimeout(retryTimeoutId)
      }
      if (healthCheckIntervalId) {
        clearInterval(healthCheckIntervalId)
      }
      if (currentSession) {
        currentSession
          .close()
          .then(() => console.info('[zenoh] Session closed'))
          .catch((err) => console.error('[zenoh] Error closing session:', err))
      }
      setSession(null)
    }
  }, [routerUrl])

  return { status, error, routerUrl, session }
}
