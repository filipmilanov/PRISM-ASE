// Session storage keys for the 3D editor sub-mode and pending edits.
const SUB_MODE_KEY = 'prism.3d-editor-submode'
const PENDING_KEY = 'prism.3d-editor-pending'
const SCHEMA_VERSION = 1

export type EditorSubMode =
  | 'split-merge'
  | 'select-edit'
  | 'split-move'
  | 'delete'
  | 'edit-raceline'

export interface PersistedEditorSubMode {
  editorSubMode: EditorSubMode
}

/**
 * Unapplied editor edits, keyed by track fingerprint.
 * Restored only when the track fingerprint matches.
 */
export interface PersistedPendingEdits {
  trackFingerprint: string | null
  json: string
  /** Serialized staged raceline points, restored on remount. */
  racelineJson: string | null
}

const SUB_MODES: ReadonlySet<string> = new Set<EditorSubMode>([
  'split-merge',
  'select-edit',
  'split-move',
  'delete',
  'edit-raceline',
])

export function loadEditorSubMode(): EditorSubMode | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(SUB_MODE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: number } & Partial<PersistedEditorSubMode>
    if (parsed.v !== SCHEMA_VERSION) return null
    if (!parsed.editorSubMode || !SUB_MODES.has(parsed.editorSubMode)) return null
    return parsed.editorSubMode
  } catch {
    return null
  }
}

export function saveEditorSubMode(state: EditorSubMode): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(
      SUB_MODE_KEY,
      JSON.stringify({ v: SCHEMA_VERSION, editorSubMode: state }),
    )
  } catch {
    // Best-effort: a full/locked sessionStorage just means no restore next time.
  }
}

export function loadPendingEdits(): PersistedPendingEdits | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: number } & Partial<PersistedPendingEdits>
    if (parsed.v !== SCHEMA_VERSION) return null
    if (typeof parsed.json !== 'string') return null
    const trackFingerprint =
      typeof parsed.trackFingerprint === 'string' ? parsed.trackFingerprint : null
    const racelineJson = typeof parsed.racelineJson === 'string' ? parsed.racelineJson : null
    return { trackFingerprint, json: parsed.json, racelineJson }
  } catch {
    return null
  }
}

export function savePendingEdits(state: PersistedPendingEdits): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ v: SCHEMA_VERSION, ...state }))
  } catch {
    // Best-effort only.
  }
}

export function clearPendingEdits(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Best-effort only.
  }
}

// Driven-path toggle

const DRIVEN_PATH_KEY = 'prism.3d-driven-path'

export function loadDrivenPathEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(DRIVEN_PATH_KEY)
    if (!raw) return false
    return JSON.parse(raw) as boolean
  } catch {
    return false
  }
}

export function saveDrivenPathEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(DRIVEN_PATH_KEY, JSON.stringify(enabled))
  } catch {
    // Best-effort only.
  }
}
