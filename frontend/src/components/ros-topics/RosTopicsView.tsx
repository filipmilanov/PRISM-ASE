import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sample, Session, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../../context/useZenohSession'
import { decodeInWorker } from '../../lib/cdr-worker-client'
import { SCHEMAS } from '../../generated/schemas'
import { TopicList, type TopicEntry } from './TopicList'
import { TopicValueCard, type TopicSampleData } from './TopicValueCard'
import { RELATIVE_TIME_REFRESH_MS, THIRTY_FPS_FLUSH_INTERVAL_MS } from '../../constants'

const EXCLUDED_TOPICS = new Set(['/parameter_events'])

/**
 * Converts a rosType from the protocol contract (which may contain /msg/ or /srv/
 * segments) to the flat key used in the generated SCHEMAS map.
 *
 *   rcl_interfaces/msg/ParameterEvent  →  rcl_interfaces/ParameterEvent
 *   nav_msgs/msg/Path                  →  nav_msgs/Path
 *   fs_msgs/ControlCommand             →  fs_msgs/ControlCommand
 */
function rosTypeToSchemaKey(rosType: string): string {
  return rosType.replace(/\/msg\//, '/').replace(/\/srv\//, '/')
}

export default function RosTopicsView({ isVisible }: { isVisible: boolean }) {
  const { t } = useTranslation()
  const { contract, session, status, error: sessionError } = useZenohSession()

  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set())
  const [topicSamples, setTopicSamples] = useState<Map<string, TopicSampleData>>(new Map())
  const [topicErrors, setTopicErrors] = useState<Map<string, string>>(new Map())
  const [now, setNow] = useState(0)

  const selectedRef = useRef<Set<string>>(new Set())
  const subscriptionGenerationRef = useRef(0)
  const subscribersRef = useRef<Map<string, Subscriber | null>>(new Map())
  const sharedSessionRef = useRef<Session | null>(null)

  // Pending topic-sample updates accumulated since the last flush.
  const pendingSamplesRef = useRef<Map<string, TopicSampleData>>(new Map())
  // Pending error updates. null = "clear the error for this topic" sentinel.
  const pendingErrorsRef = useRef<Map<string, string | null>>(new Map())
  const lastFlushRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Build the topic list from the contract, filtering excluded topics.
  const topics: TopicEntry[] = useMemo(() => {
    if (!contract) return []
    const entries: TopicEntry[] = []
    for (const [rosPath, meta] of Object.entries(contract.interfaces.topics)) {
      if (EXCLUDED_TOPICS.has(rosPath)) continue
      if (!rosPath.startsWith('/fsds/')) continue
      const schemaKey = rosTypeToSchemaKey(meta.rosType)
      const hasSchema = schemaKey in SCHEMAS
      entries.push({ rosPath, rosType: meta.rosType, hasSchema })
    }
    // Sort: /clock first, then alphabetically.
    entries.sort((a, b) => {
      if (a.rosPath === '/clock') return -1
      if (b.rosPath === '/clock') return 1
      return a.rosPath.localeCompare(b.rosPath)
    })
    return entries
  }, [contract])

  const hasSession = status === 'connected'
  const topicBrowserEnabled = isVisible && hasSession && selectedTopics.size > 0

  // Keep selectedRef in sync.
  useEffect(() => {
    selectedRef.current = selectedTopics
  }, [selectedTopics])

  const clearFlushTimer = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current)
      timerRef.current = undefined
    }
    pendingSamplesRef.current = new Map()
    pendingErrorsRef.current = new Map()
  }, [])

  // Flush accumulated topic samples and errors to React state,
  // throttled to at most once per THIRTY_FPS_FLUSH_INTERVAL_MS.
  const scheduleFlush = useCallback(() => {
    if (timerRef.current !== undefined) return

    const now = Date.now()
    const elapsed = now - lastFlushRef.current
    const delay = Math.max(0, THIRTY_FPS_FLUSH_INTERVAL_MS - elapsed)

    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      lastFlushRef.current = Date.now()

      // Snapshot pending data before setState (the functional updater
      // runs after this callback returns).
      if (pendingSamplesRef.current.size > 0) {
        const samplesSnapshot = new Map(pendingSamplesRef.current)
        pendingSamplesRef.current = new Map()
        setTopicSamples((prev) => {
          const next = new Map(prev)
          for (const [key, value] of samplesSnapshot) {
            next.set(key, value)
          }
          return next
        })
      }

      if (pendingErrorsRef.current.size > 0) {
        const errorsSnapshot = new Map(pendingErrorsRef.current)
        pendingErrorsRef.current = new Map()
        setTopicErrors((prev) => {
          const next = new Map(prev)
          for (const [key, value] of errorsSnapshot) {
            if (value === null) {
              next.delete(key)
            } else {
              next.set(key, value)
            }
          }
          return next
        })
      }
    }, delay)
  }, [])

  // Per-topic subscribe/unsubscribe; only a session reconnect rebuilds all.
  useEffect(() => {
    // Session changed: discard old subscribers and bump generation.
    if (sharedSessionRef.current !== session) {
      sharedSessionRef.current = session
      subscribersRef.current = new Map()
      subscriptionGenerationRef.current += 1
    }

    if (!topicBrowserEnabled || !session || !contract) {
      clearFlushTimer()
      return
    }

    const generation = subscriptionGenerationRef.current
    const subs = subscribersRef.current

    // At most one decode in-flight per topic; latest sample overwrites pending.
    const topicInFlight = new Map<string, boolean>()
    const topicPendingBytes = new Map<string, Uint8Array | null>()

    // Undeclare deselected topics (fire-and-forget).
    for (const [rosPath, subscriber] of subs) {
      if (selectedTopics.has(rosPath)) continue
      if (subscriber) void subscriber.undeclare().catch(() => {})
      subs.delete(rosPath)
    }

    for (const rosPath of selectedTopics) {
      if (subs.has(rosPath)) continue
      const meta = contract.interfaces.topics[rosPath]
      if (!meta) continue

      const schemaKey = rosTypeToSchemaKey(meta.rosType)
      if (!(schemaKey in SCHEMAS)) {
        pendingErrorsRef.current.set(rosPath, t('rosTopics.noSchema'))
        scheduleFlush()
        continue
      }

      // Prevent duplicate subscriber declarations.
      subs.set(rosPath, null)
      void session
        .declareSubscriber(meta.zenohKeyExpr, {
          handler: (sample: Sample) => {
            if (
              generation !== subscriptionGenerationRef.current ||
              !selectedRef.current.has(rosPath)
            ) {
              return
            }
            try {
              const bytes = sample.payload().toBytes()
              // Coalesce: at most one decode per topic, latest overwrites pending.
              if (topicInFlight.get(rosPath)) {
                topicPendingBytes.set(rosPath, bytes)
                return
              }

              const doDecode = (payload: Uint8Array) => {
                topicInFlight.set(rosPath, true)
                topicPendingBytes.set(rosPath, null)
                const buf = (payload.buffer as ArrayBuffer).slice(
                  payload.byteOffset,
                  payload.byteOffset + payload.byteLength,
                )
                void decodeInWorker(schemaKey, buf)
                  .then((raw) => {
                    const pending = topicPendingBytes.get(rosPath)
                    topicPendingBytes.set(rosPath, null)
                    if (pending) {
                      // Drain pending buffer first (FIFO).
                      doDecode(pending)
                    } else {
                      topicInFlight.set(rosPath, false)
                    }
                    if (
                      generation !== subscriptionGenerationRef.current ||
                      !selectedRef.current.has(rosPath)
                    ) {
                      return
                    }
                    const value = raw as Record<string, unknown>
                    pendingSamplesRef.current.set(rosPath, { value, receivedAtMs: Date.now() })
                    pendingErrorsRef.current.set(rosPath, null)
                    scheduleFlush()
                  })
                  .catch((err: unknown) => {
                    const pending = topicPendingBytes.get(rosPath)
                    topicPendingBytes.set(rosPath, null)
                    if (pending) {
                      doDecode(pending)
                    } else {
                      topicInFlight.set(rosPath, false)
                    }
                    if (
                      generation !== subscriptionGenerationRef.current ||
                      !selectedRef.current.has(rosPath)
                    ) {
                      return
                    }
                    const message = err instanceof Error ? err.message : String(err)
                    pendingSamplesRef.current.delete(rosPath)
                    pendingErrorsRef.current.set(
                      rosPath,
                      t('rosTopics.deserializationError', { message }),
                    )
                    scheduleFlush()
                  })
              }
              doDecode(bytes)
            } catch {
              /* ignore */
            }
          },
        })
        .then((subscriber) => {
          // Topic deselected mid-declaration: tear down.
          if (
            generation !== subscriptionGenerationRef.current ||
            !selectedRef.current.has(rosPath)
          ) {
            void subscriber.undeclare().catch(() => {})
            if (subs.get(rosPath) === null) subs.delete(rosPath)
            return
          }
          subs.set(rosPath, subscriber)
        })
        .catch((err: unknown) => {
          if (generation !== subscriptionGenerationRef.current) return
          subs.delete(rosPath)
          const message = err instanceof Error ? err.message : String(err)
          pendingErrorsRef.current.set(rosPath, t('rosTopics.subscriberError', { message }))
          scheduleFlush()
        })
    }
  }, [session, topicBrowserEnabled, contract, selectedTopics, clearFlushTimer, scheduleFlush, t])

  // Stop flush timer on unmount; bump generation to silence handlers.
  useEffect(() => {
    return () => {
      subscriptionGenerationRef.current += 1
      clearFlushTimer()
    }
  }, [clearFlushTimer])

  // Periodically re-render to update "X.Xs ago" labels.
  useEffect(() => {
    if (topicSamples.size === 0) return
    const interval = setInterval(() => {
      setNow(Date.now())
    }, RELATIVE_TIME_REFRESH_MS)
    return () => clearInterval(interval)
  }, [topicSamples.size])

  const handleToggle = useCallback((rosPath: string) => {
    setSelectedTopics((prev) => {
      const next = new Set(prev)
      if (next.has(rosPath)) {
        next.delete(rosPath)
      } else {
        next.add(rosPath)
      }
      return next
    })
  }, [])

  // --- Render ---

  // Loading state: contract not yet loaded.
  if (!contract) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
        <CircularProgress aria-label={t('loader.ariaLabel')} />
      </Box>
    )
  }

  const selectedArray = Array.from(selectedTopics)

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', gap: 2 }}>
        {/* Left panel: topic list */}
        <Box sx={{ width: 300, flexShrink: 0 }}>
          <TopicList
            topics={topics}
            selected={selectedTopics}
            disabled={!hasSession}
            onToggle={handleToggle}
          />
        </Box>

        {/* Right panel: live values */}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {selectedArray.length === 0 ? (
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                height: '100%',
              }}
            >
              <Typography variant="body1" color="text.secondary">
                {t('rosTopics.noSelection')}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {status !== 'connected' && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {status !== 'error' && (
                    <CircularProgress size={16} aria-label={t('loader.ariaLabel')} />
                  )}
                  <Typography
                    variant="body2"
                    color={status === 'error' ? 'error' : 'text.secondary'}
                  >
                    {status === 'error'
                      ? sessionError
                        ? t('rosTopics.subscriberError', { message: sessionError })
                        : t('rosTopics.browserError')
                      : t('rosTopics.browserConnecting')}
                  </Typography>
                </Box>
              )}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
                  gap: 2,
                  alignContent: 'start',
                }}
              >
                {selectedArray.map((rosPath) => {
                  const meta = contract.interfaces.topics[rosPath]
                  return (
                    <TopicValueCard
                      key={rosPath}
                      rosPath={rosPath}
                      rosType={meta?.rosType ?? 'unknown'}
                      sample={topicSamples.get(rosPath) ?? null}
                      error={topicErrors.get(rosPath) ?? null}
                      now={now}
                    />
                  )
                })}
              </Box>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}
