import { useEffect, useRef, type MutableRefObject } from 'react'
import { type Sample, type Session, type Subscriber } from '@eclipse-zenoh/zenoh-ts'
import { getReader } from '../zenoh/cdr'
import { decodeInWorker } from '../lib/cdr-worker-client'
import { addFrameCallback } from '../lib/sharedRaf'

export interface ZenohChannelOptions {
  /** Offload CDR deserialization to a Web Worker. Adds ~1 frame latency. */
  useWorker?: boolean | (() => boolean)
  /** Called after dataRef.current is updated with a newly-decoded value. */
  onUpdate?: () => void
}

/** Subscribe to a Zenoh key expression with zero React re-renders: callback → ref → rAF → decode.
 *
 * @returns A stable ref whose `.current` is the latest decoded value, or `null` initially.
 */
export function useZenohChannel<N>(
  session: Session | null,
  keyExpr: string | null,
  typeName: string,
  normalize: (raw: Record<string, unknown>) => N,
  enabled: boolean | (() => boolean) = true,
  opts: ZenohChannelOptions = {},
): MutableRefObject<N | null> {
  const dataRef = useRef<N | null>(null)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const normalizeRef = useRef(normalize)
  normalizeRef.current = normalize
  const onUpdateRef = useRef<(() => void) | undefined>(undefined)
  onUpdateRef.current = opts.onUpdate
  const useWorker =
    typeof opts.useWorker === 'function' ? opts.useWorker() : (opts.useWorker ?? false)

  const subscriberRef = useRef<Subscriber | null>(null)
  const readerRef = useRef<ReturnType<typeof getReader> | null>(null)
  const generationRef = useRef(0)
  const latestPayloadRef = useRef<Uint8Array | null>(null)

  useEffect(() => {
    const enabled =
      typeof enabledRef.current === 'function' ? enabledRef.current() : enabledRef.current
    if (!session || !keyExpr || !enabled) {
      if (subscriberRef.current) {
        void subscriberRef.current.undeclare().catch(() => {})
        subscriberRef.current = null
      }
      readerRef.current = null
      latestPayloadRef.current = null
      dataRef.current = null
      return
    }

    const gen = ++generationRef.current
    let cancelled = false

    if (!useWorker) {
      readerRef.current = getReader(typeName)
    }

    void session
      .declareSubscriber(keyExpr, {
        handler: (sample: Sample) => {
          if (cancelled || gen !== generationRef.current) return
          try {
            // Copy: Zenoh may reuse the backing ArrayBuffer. .slice() on the
            // already-returned Uint8Array is one allocation.
            latestPayloadRef.current = sample.payload().toBytes().slice()
          } catch {
            /* ignore malformed payloads */
          }
        },
      })
      .then((sub) => {
        if (cancelled || gen !== generationRef.current) {
          void sub.undeclare().catch(() => {})
          return
        }
        subscriberRef.current = sub
      })
      .catch(() => {
        if (!cancelled) {
          readerRef.current = null
          latestPayloadRef.current = null
        }
      })

    return () => {
      cancelled = true
      if (subscriberRef.current) {
        void subscriberRef.current.undeclare().catch(() => {})
        subscriberRef.current = null
      }
      readerRef.current = null
      latestPayloadRef.current = null
      dataRef.current = null
    }
  }, [session, keyExpr, typeName, useWorker])

  const decodeInFlightRef = useRef(false)

  useEffect(() => {
    if (!session) {
      dataRef.current = null
      return
    }

    function poll() {
      const reader = readerRef.current
      const normalizeFn = normalizeRef.current
      const enabled =
        typeof enabledRef.current === 'function' ? enabledRef.current() : enabledRef.current

      if (enabled) {
        if (useWorker) {
          // Decode in worker.
          const payload = latestPayloadRef.current
          if (payload && !decodeInFlightRef.current) {
            latestPayloadRef.current = null
            decodeInFlightRef.current = true
            const buffer = payload.buffer.slice(
              payload.byteOffset,
              payload.byteOffset + payload.byteLength,
            ) as ArrayBuffer
            void decodeInWorker(typeName, buffer)
              .then((raw) => {
                try {
                  dataRef.current = normalizeFn(raw as Record<string, unknown>)
                  onUpdateRef.current?.()
                } catch {
                  /* skip malformed */
                }
              })
              .catch(() => {
                /* skip decode errors */
              })
              .finally(() => {
                decodeInFlightRef.current = false
              })
          }
        } else {
          // Decode on main thread.
          const payload = latestPayloadRef.current
          if (payload && reader) {
            latestPayloadRef.current = null
            try {
              const raw = reader.readMessage(payload) as Record<string, unknown>
              dataRef.current = normalizeFn(raw)
              onUpdateRef.current?.()
            } catch {
              /* skip malformed samples */
            }
          }
        }
      }
    }

    // Use the shared rAF loop so multiple live channels share one per-frame wakeup.
    return addFrameCallback(poll)
  }, [session, typeName, useWorker])

  return dataRef
}
