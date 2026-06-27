import { parse } from '@foxglove/rosmsg'
import { MessageReader as FoxgloveReader } from '@foxglove/rosmsg2-serialization'
import { SCHEMAS } from '../generated/schemas'
import { packTrackMessage, packedTrackTransferables } from '../lib/trackPacking'

const TRACK_SCHEMA = 'fs_msgs/Track'

// The app tsconfig uses the DOM lib (not WebWorker), so `self` is typed as Window
// whose postMessage does not accept a transfer list. Narrow to the worker signature.
const workerScope = self as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}

// Preload all readers at startup (stateless, cached).
const readerCache = new Map<string, FoxgloveReader>()

function getReader(typeName: string): FoxgloveReader {
  let reader = readerCache.get(typeName)
  if (!reader) {
    const text = SCHEMAS[typeName]
    if (!text) throw new Error(`no schema for '${typeName}'`)
    const defs = parse(text, { ros2: true })
    reader = new FoxgloveReader(defs)
    readerCache.set(typeName, reader)
  }
  return reader
}

for (const typeName of Object.keys(SCHEMAS)) {
  try {
    getReader(typeName)
  } catch {
    /* skip */
  }
}

// Message types
interface DecodeRequest {
  id: number
  type: 'decode'
  schemaName: string
  buffer: ArrayBuffer
}

/** Decode fs_msgs/Track and pack it into transferable typed arrays in one hop,
 *  so the main thread never pays a structured clone for the Track result. */
interface DecodeTrackRequest {
  id: number
  type: 'decode-track'
  buffer: ArrayBuffer
}

type WorkerRequest = DecodeRequest | DecodeTrackRequest

// Request handler
self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data

  if (msg.type === 'decode-track') {
    try {
      const reader = getReader(TRACK_SCHEMA)
      const decoded = reader.readMessage(new Uint8Array(msg.buffer))
      const packed = packTrackMessage(decoded)
      workerScope.postMessage(
        { id: msg.id, type: 'track-result', success: true, packed },
        packedTrackTransferables(packed),
      )
    } catch (err) {
      workerScope.postMessage({
        id: msg.id,
        type: 'track-result',
        success: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
    return
  }

  const { id, schemaName, buffer } = msg
  try {
    const reader = getReader(schemaName)
    const result = reader.readMessage(new Uint8Array(buffer))
    workerScope.postMessage({ id, type: 'decode-result', schemaName, success: true, result })
  } catch (err) {
    workerScope.postMessage({
      id,
      type: 'decode-result',
      schemaName,
      success: false,
      error: err instanceof Error ? err.message : String(err),
    })
  }
}
