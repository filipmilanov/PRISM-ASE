// Per-session persistence of the 3D editor so that switching panels and returning
// restores where you left off: the viewer/editor mode and editor sub-mode, plus
// any unapplied (dirty) sector/override edits. Kept separate from the camera-view
// cache (see cameraViewStorage) and the track-state cache (see
// ThreeDVisualizationPage) so none parses another's payload.
const MODE_KEY = 'prism.3d-editor-mode'
const PENDING_KEY = 'prism.3d-editor-pending'
const SCHEMA_VERSION = 1

export type ViewerMode = 'viewer' | 'editor'
export type EditorSubMode = 'split-merge' | 'select-edit'

export interface PersistedEditorMode {
  mode: ViewerMode
  editorSubMode: EditorSubMode
}

/**
 * Unapplied editor edits (split boundaries, segment names, parameter overrides),
 * serialized in the same backend document format produced by
 * getCurrentSegmentOverrideJson. Tied to the track fingerprint so the edits are
 * only re-applied when returning to the same track.
 */
export interface PersistedPendingEdits {
  trackFingerprint: string | null
  json: string
}

const MODES: ReadonlySet<string> = new Set<ViewerMode>(['viewer', 'editor'])
const SUB_MODES: ReadonlySet<string> = new Set<EditorSubMode>(['split-merge', 'select-edit'])

export function loadEditorMode(): PersistedEditorMode | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(MODE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: number } & Partial<PersistedEditorMode>
    if (parsed.v !== SCHEMA_VERSION) return null
    if (!parsed.mode || !MODES.has(parsed.mode)) return null
    const editorSubMode =
      parsed.editorSubMode && SUB_MODES.has(parsed.editorSubMode)
        ? parsed.editorSubMode
        : 'split-merge'
    return { mode: parsed.mode, editorSubMode }
  } catch {
    return null
  }
}

export function saveEditorMode(state: PersistedEditorMode): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(MODE_KEY, JSON.stringify({ v: SCHEMA_VERSION, ...state }))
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
    return { trackFingerprint, json: parsed.json }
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
