import { useState, useRef, useCallback, useEffect } from 'react'
import { THIRTY_FPS_FLUSH_INTERVAL_MS } from '../constants'

/** useState variant that batches updates at ~30 fps. Accumulates the latest updater in a ref. */
export function useThrottledState<T>(
  initialState: T | (() => T),
  throttleMs = THIRTY_FPS_FLUSH_INTERVAL_MS,
): [T, (updater: (prev: T) => T) => void] {
  const [state, setState] = useState<T>(initialState)
  const pendingFnRef = useRef<((prev: T) => T) | null>(null)
  const lastFlushRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current)
        timerRef.current = undefined
      }
    }
  }, [])

  const scheduleUpdate = useCallback(
    (updater: (prev: T) => T) => {
      // Overwrite; only the latest updater matters per frame.
      pendingFnRef.current = updater

      if (timerRef.current !== undefined) return

      const elapsed = Date.now() - lastFlushRef.current
      const delay = Math.max(0, throttleMs - elapsed)

      timerRef.current = setTimeout(() => {
        timerRef.current = undefined
        if (!mountedRef.current) {
          pendingFnRef.current = null
          return
        }
        lastFlushRef.current = Date.now()
        const fn = pendingFnRef.current
        pendingFnRef.current = null
        if (fn) {
          setState((prev) => fn(prev))
        }
      }, delay)
    },
    [throttleMs],
  )

  return [state, scheduleUpdate]
}
