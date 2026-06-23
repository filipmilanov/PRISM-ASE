import { parse } from '@foxglove/rosmsg'
import { MessageReader as FoxgloveReader } from '@foxglove/rosmsg2-serialization'
import { SCHEMAS } from '../generated/schemas'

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

interface DecodeResponse {
  id: number
  type: 'decode-result'
  schemaName: string
  success: boolean
  result?: unknown
  error?: string
}

// Request handler
self.onmessage = (event: MessageEvent<DecodeRequest>) => {
  const { id, schemaName, buffer } = event.data

  try {
    const reader = getReader(schemaName)
    const result = reader.readMessage(new Uint8Array(buffer))
    const response: DecodeResponse = {
      id,
      type: 'decode-result',
      schemaName,
      success: true,
      result,
    }
    self.postMessage(response)
  } catch (err) {
    const response: DecodeResponse = {
      id,
      type: 'decode-result',
      schemaName,
      success: false,
      error: err instanceof Error ? err.message : String(err),
    }
    self.postMessage(response)
  }
}
