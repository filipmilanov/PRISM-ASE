/** Manages a CDR-deserialization Web Worker with a Promise-based API. */

type DecodeCallback = (
  result: { success: true; value: unknown } | { success: false; error: string },
) => void

interface DecodeRequest {
  id: number
  type: 'decode'
  schemaName: string
  buffer: ArrayBuffer
}

interface DecodeResponse {
  id: number
  type: 'decode-result'
  schemaName: string
  success: boolean
  result?: unknown
  error?: string
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, DecodeCallback>()

/** Create the worker once (idempotent). */
export function initCdrWorker(): void {
  if (worker) return
  worker = new Worker(new URL('../workers/cdr-worker.ts', import.meta.url), {
    type: 'module',
  })
  worker.onmessage = (event: MessageEvent<DecodeResponse>) => {
    const msg = event.data
    const cb = pending.get(msg.id)
    if (!cb) return
    pending.delete(msg.id)
    if (msg.success) {
      cb({ success: true, value: msg.result })
    } else {
      cb({ success: false, error: msg.error ?? 'Unknown worker error' })
    }
  }
  worker.onerror = (event: ErrorEvent) => {
    // On crash: reject pending, terminate, clear for lazy recreation.
    for (const [id, cb] of pending) {
      cb({ success: false, error: event.message ?? 'Worker error' })
      pending.delete(id)
    }
    worker?.terminate()
    worker = null
  }
}

/** Decode a CDR blob in the worker. Transfers the buffer (zero-copy); caller must not reuse it. */
export function decodeInWorker(schemaName: string, buffer: ArrayBuffer): Promise<unknown> {
  if (!worker) {
    initCdrWorker()
  }
  if (!worker) {
    return Promise.reject(new Error('CDR worker not initialized'))
  }
  const id = nextId++
  worker.postMessage({ id, type: 'decode', schemaName, buffer } satisfies DecodeRequest, [buffer])
  return new Promise((resolve, reject) => {
    pending.set(id, (result) => {
      if (result.success) {
        resolve(result.value)
      } else {
        reject(new Error(result.error))
      }
    })
  })
}

/** Tear down the worker and reject all in-flight requests. */
export function terminateCdrWorker(): void {
  worker?.terminate()
  worker = null
  for (const [, cb] of pending) {
    cb({ success: false, error: 'Worker terminated' })
  }
  pending.clear()
}
