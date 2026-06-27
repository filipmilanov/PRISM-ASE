/**
 * A single shared requestAnimationFrame loop fanning out to all registered
 * callbacks. One browser-scheduled wakeup per frame.
 *
 * Callbacks must be cheap and must not throw (errors are swallowed). The loop
 * runs only while callbacks are registered and stops when the last unregisters.
 */

const callbacks = new Set<() => void>()
let handle = 0

function tick(): void {
  // Iterate a snapshot so a callback can unregister itself mid-tick.
  for (const cb of [...callbacks]) {
    try {
      cb()
    } catch {
      /* never let one callback break the shared loop */
    }
  }
  handle = callbacks.size > 0 ? requestAnimationFrame(tick) : 0
}

/** Register a per-frame callback. Returns an unsubscribe function. */
export function addFrameCallback(cb: () => void): () => void {
  callbacks.add(cb)
  if (handle === 0) handle = requestAnimationFrame(tick)
  return () => removeFrameCallback(cb)
}

export function removeFrameCallback(cb: () => void): void {
  callbacks.delete(cb)
  if (callbacks.size === 0 && handle !== 0) {
    cancelAnimationFrame(handle)
    handle = 0
  }
}
