import { useState, useEffect } from 'react'
import type { Session } from '@eclipse-zenoh/zenoh-ts'
import { openSession } from '../lib/zenoh-client'
import {
  MILLISECONDS_PER_SECOND,
  ZENOH_CONNECTION_TIMEOUT_MS,
  ZENOH_RETRY_DELAY_MS,
} from '../constants'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface ZenohConnection {
  status: ConnectionStatus
  error: string | null
  routerUrl: string
  session: Session | null
}

export function useZenohConnection(
  routerUrl: string,
  enabled = true,
  retryOnFailure = true,
  attemptKey: unknown = 0,
): ZenohConnection {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [connectedAttemptKey, setConnectedAttemptKey] = useState<unknown>(attemptKey)

  useEffect(() => {
    if (!enabled) {
      return
    }

    let cancelled = false
    let currentSession: Session | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let retryTimeoutId: ReturnType<typeof setTimeout> | null = null

    const connect = async () => {
      if (cancelled) return

      let attemptTimedOut = false
      setStatus('connecting')
      setError(null)

      try {
        console.info('[zenoh] Connecting to', routerUrl)

        // Race between connection and timeout
        const connectionPromise = openSession(routerUrl)
        void connectionPromise
          .then((lateSession) => {
            if (cancelled || attemptTimedOut) {
              return lateSession.close()
            }
          })
          .catch(() => {})
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            attemptTimedOut = true
            reject(new Error(`Connection timeout after ${ZENOH_CONNECTION_TIMEOUT_MS}ms`))
          }, ZENOH_CONNECTION_TIMEOUT_MS)
        })

        const newSession = await Promise.race([connectionPromise, timeoutPromise])
        attemptTimedOut = false

        // Clear timeout if connection succeeded
        if (timeoutId) {
          clearTimeout(timeoutId)
          timeoutId = null
        }

        currentSession = newSession

        if (!cancelled) {
          setConnectedAttemptKey(attemptKey)
          setSession(newSession)
          setStatus('connected')
          setError(null)
          console.info('[zenoh] Connected successfully')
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
          // Report 'error' instead of perpetual 'connecting' when retries are off.
          setConnectedAttemptKey(attemptKey)
          setError(message)
          setStatus('error')

          if (retryOnFailure) {
            console.info(
              `[zenoh] Retrying connection in ${ZENOH_RETRY_DELAY_MS / MILLISECONDS_PER_SECOND}s...`,
            )
            retryTimeoutId = setTimeout(() => {
              connect()
            }, ZENOH_RETRY_DELAY_MS)
          }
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
      if (currentSession) {
        currentSession
          .close()
          .then(() => console.info('[zenoh] Session closed'))
          .catch((err) => console.error('[zenoh] Error closing session:', err))
      }
      setSession(null)
    }
  }, [routerUrl, enabled, retryOnFailure, attemptKey])

  const sessionMatchesAttempt = Object.is(connectedAttemptKey, attemptKey)

  return {
    status: enabled ? (sessionMatchesAttempt ? status : 'connecting') : 'disconnected',
    error: enabled ? error : null,
    routerUrl,
    session: enabled && sessionMatchesAttempt ? session : null,
  }
}
