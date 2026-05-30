const RECORDINGS_DIR: string =
  import.meta.env.VITE_PRISM_RECORDINGS_DIR || 'rerun-recordings'

async function getRecordingsDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(RECORDINGS_DIR, { create: true })
}

export async function saveRecording(name: string, bytes: Uint8Array): Promise<void> {
  const dir = await getRecordingsDir()
  const fileHandle = await dir.getFileHandle(`${name}.rrd`, { create: true })
  const writable = await fileHandle.createWritable()
  await writable.write(bytes as FileSystemWriteChunkType)
  await writable.close()
}
