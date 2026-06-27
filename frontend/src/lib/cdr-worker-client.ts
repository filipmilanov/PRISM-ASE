/** Manages a CDR-deserialization Web Worker with a Promise-based API. */
import type { PackedTrack } from './trackPacking'

interface DecodeResultResponse {
  id: number
  type: 'decode-result'
  schemaName: string
  success: boolean
  result?: unknown
  error?: string
}

interface TrackResultResponse {
  id: number
  type: 'track-result'
  success: boolean
  packed?: PackedTrack
  error?: string
}

type WorkerResponse = DecodeResultResponse | TrackResultResponse

interface PendingEntry {
  onResult: (msg: WorkerResponse) => void
  onError: (message: string) => void
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, PendingEntry>()

/** Create the worker once (idempotent). */
export function initCdrWorker(): void {
  if (worker) return
  worker = new Worker(new URL('../workers/cdr-worker.ts', import.meta.url), {
    type: 'module',
  })
  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const msg = event.data
    const entry = pending.get(msg.id)
    if (!entry) return
    pending.delete(msg.id)
    entry.onResult(msg)
  }
  worker.onerror = (event: ErrorEvent) => {
    // On crash: reject pending, terminate, clear for lazy recreation.
    for (const [id, entry] of pending) {
      entry.onError(event.message ?? 'Worker error')
      pending.delete(id)
    }
    worker?.terminate()
    worker = null
  }
}

function ensureWorker(): Worker | null {
  if (!worker) initCdrWorker()
  return worker
}

/** Decode a CDR blob in the worker. Transfers the buffer (zero-copy); caller must not reuse it. */
export function decodeInWorker(schemaName: string, buffer: ArrayBuffer): Promise<unknown> {
  const w = ensureWorker()
  if (!w) return Promise.reject(new Error('CDR worker not initialized'))
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, {
      onResult: (msg) => {
        if (msg.type === 'decode-result' && msg.success) resolve(msg.result)
        else reject(new Error((msg as DecodeResultResponse).error ?? 'Unknown worker error'))
      },
      onError: (message) => reject(new Error(message)),
    })
    w.postMessage({ id, type: 'decode', schemaName, buffer }, [buffer])
  })
}

/**
 * Decode an fs_msgs/Track blob and pack it into transferable typed arrays in the
 * worker. The result arrives zero-copy (no structured clone). Transfers `buffer`
 * in; caller must not reuse it.
 */
export function decodeTrackInWorker(buffer: ArrayBuffer): Promise<PackedTrack> {
  const w = ensureWorker()
  if (!w) return Promise.reject(new Error('CDR worker not initialized'))
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, {
      onResult: (msg) => {
        if (msg.type === 'track-result' && msg.success && msg.packed) resolve(msg.packed)
        else reject(new Error((msg as TrackResultResponse).error ?? 'Track decode failed'))
      },
      onError: (message) => reject(new Error(message)),
    })
    w.postMessage({ id, type: 'decode-track', buffer }, [buffer])
  })
}

/** Tear down the worker and reject all in-flight requests. */
export function terminateCdrWorker(): void {
  worker?.terminate()
  worker = null
  for (const [, entry] of pending) {
    entry.onError('Worker terminated')
  }
  pending.clear()
}
