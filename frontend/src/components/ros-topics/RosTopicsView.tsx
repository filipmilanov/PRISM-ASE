import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sample, Subscriber } from '@eclipse-zenoh/zenoh-ts'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'

import { useZenohSession } from '../../context/useZenohSession'
import { getReader } from '../../zenoh/cdr'
import { SCHEMAS } from '../../generated/schemas'
import { TopicList, type TopicEntry } from './TopicList'
import { TopicValueCard, type TopicSampleData } from './TopicValueCard'
import { RELATIVE_TIME_REFRESH_MS, THIRTY_FPS_FLUSH_INTERVAL_MS } from '../../constants'

const EXCLUDED_TOPICS = new Set(['/parameter_events'])
type TopicSubscriber = Subscriber | null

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
  const { contract, session, status } = useZenohSession()

  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set())
  const [topicSamples, setTopicSamples] = useState<Map<string, TopicSampleData>>(new Map())
  const [topicErrors, setTopicErrors] = useState<Map<string, string>>(new Map())
  const [now, setNow] = useState(0)

  // Non-reactive tracking of active subscribers and currently-selected set.
  const subscribersRef = useRef<Map<string, TopicSubscriber>>(new Map())
  const selectedRef = useRef<Set<string>>(new Set())
  const subscriptionGenerationRef = useRef(0)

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

  // Tear down all active subscribers (stable ref-based callback).
  const teardownAll = useCallback(() => {
    subscriptionGenerationRef.current += 1
    clearFlushTimer()
    const subs = subscribersRef.current
    for (const [, subscriber] of subs) {
      if (subscriber) {
        void subscriber.undeclare()
      }
    }
    subs.clear()
  }, [clearFlushTimer])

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

  // Sync subscribers with selected topics.
  useEffect(() => {
    if (!isVisible || !session || !contract || !hasSession) {
      teardownAll()
      return
    }

    // Declare subscribers for newly selected topics.
    for (const rosPath of selectedTopics) {
      if (subscribersRef.current.has(rosPath)) continue

      const meta = contract.interfaces.topics[rosPath]
      if (!meta) continue

      const schemaKey = rosTypeToSchemaKey(meta.rosType)
      if (!(schemaKey in SCHEMAS)) {
        pendingErrorsRef.current.set(rosPath, t('rosTopics.noSchema'))
        scheduleFlush()
        continue
      }

      let reader: ReturnType<typeof getReader>
      try {
        reader = getReader(schemaKey)
      } catch {
        pendingErrorsRef.current.set(rosPath, t('rosTopics.noSchema'))
        scheduleFlush()
        continue
      }

      const keyExpr = meta.zenohKeyExpr

      // Track that we're subscribing so rapid toggles don't create duplicates.
      subscribersRef.current.set(rosPath, null)
      const subscriptionGeneration = subscriptionGenerationRef.current

      session
        .declareSubscriber(keyExpr, {
          handler: (sample: Sample) => {
            try {
              const payload = sample.payload().toBytes()
              const value = reader.readMessage(payload) as Record<string, unknown>
              pendingSamplesRef.current.set(rosPath, { value, receivedAtMs: Date.now() })
              pendingErrorsRef.current.set(rosPath, null) // Signal: clear any error for this topic
              scheduleFlush()
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err)
              pendingSamplesRef.current.delete(rosPath)
              pendingErrorsRef.current.set(
                rosPath,
                t('rosTopics.deserializationError', { message }),
              )
              scheduleFlush()
            }
          },
        })
        .then((subscriber) => {
          // Guard: if this topic was deselected while the subscription was
          // being established, undeclare and remove immediately.
          if (subscriptionGeneration !== subscriptionGenerationRef.current || !isVisible) {
            void subscriber.undeclare()
            return
          }
          if (!selectedRef.current.has(rosPath)) {
            void subscriber.undeclare()
            subscribersRef.current.delete(rosPath)
            return
          }
          subscribersRef.current.set(rosPath, subscriber)
        })
        .catch((err: unknown) => {
          if (
            subscriptionGeneration !== subscriptionGenerationRef.current ||
            !selectedRef.current.has(rosPath)
          ) {
            return
          }
          const message = err instanceof Error ? err.message : String(err)
          subscribersRef.current.delete(rosPath)
          setTopicErrors((prev) => {
            const next = new Map(prev)
            next.set(rosPath, t('rosTopics.subscriberError', { message }))
            return next
          })
        })
    }

    // Undeclare subscribers for deselected topics.
    for (const [rosPath, subscriber] of subscribersRef.current) {
      if (selectedTopics.has(rosPath)) continue
      if (subscriber) {
        void subscriber.undeclare()
      }
      subscribersRef.current.delete(rosPath)
    }
  }, [session, contract, selectedTopics, hasSession, isVisible, teardownAll, t, scheduleFlush])

  // Cleanup on unmount and when connection/visibility changes.
  useEffect(() => {
    return () => teardownAll()
  }, [session, contract, hasSession, isVisible, teardownAll])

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
          )}
        </Box>
      </Box>
    </Box>
  )
}
