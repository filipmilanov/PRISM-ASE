// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  loadEditorSubMode,
  saveEditorSubMode,
  loadPendingEdits,
  savePendingEdits,
  clearPendingEdits,
  loadDrivenPathEnabled,
  saveDrivenPathEnabled,
} from '@/components/three-d-visualization/editorStateStorage'

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('editorStateStorage: EditorSubMode', () => {
  it('returns null when nothing is stored', () => {
    expect(loadEditorSubMode()).toBeNull()
  })

  it('round-trips each valid sub-mode', () => {
    const modes = ['split-merge', 'select-edit', 'split-move', 'delete', 'edit-raceline'] as const
    for (const mode of modes) {
      saveEditorSubMode(mode)
      expect(loadEditorSubMode()).toBe(mode)
    }
  })

  it('last write wins', () => {
    saveEditorSubMode('select-edit')
    saveEditorSubMode('delete')
    expect(loadEditorSubMode()).toBe('delete')
  })

  it('returns null for an unknown sub-mode in storage', () => {
    window.sessionStorage.setItem(
      'prism.3d-editor-submode',
      JSON.stringify({ v: 1, editorSubMode: 'fly-mode' }),
    )
    expect(loadEditorSubMode()).toBeNull()
  })

  it('returns null when schema version does not match', () => {
    window.sessionStorage.setItem(
      'prism.3d-editor-submode',
      JSON.stringify({ v: 99, editorSubMode: 'delete' }),
    )
    expect(loadEditorSubMode()).toBeNull()
  })

  it('returns null for malformed JSON', () => {
    window.sessionStorage.setItem('prism.3d-editor-submode', '{not-valid-json}')
    expect(loadEditorSubMode()).toBeNull()
  })
})

describe('editorStateStorage: PendingEdits', () => {
  const edits = { trackFingerprint: 'fp-abc', json: '{"segments":[]}', racelineJson: null }

  it('returns null when nothing is stored', () => {
    expect(loadPendingEdits()).toBeNull()
  })

  it('round-trips edits including null fields', () => {
    savePendingEdits(edits)
    expect(loadPendingEdits()).toEqual(edits)
  })

  it('round-trips with non-null racelineJson', () => {
    const withRaceline = { ...edits, racelineJson: '[[0,0],[1,1]]' }
    savePendingEdits(withRaceline)
    expect(loadPendingEdits()).toEqual(withRaceline)
  })

  it('round-trips with null trackFingerprint', () => {
    savePendingEdits({ ...edits, trackFingerprint: null })
    expect(loadPendingEdits()!.trackFingerprint).toBeNull()
  })

  it('clearPendingEdits removes the stored entry', () => {
    savePendingEdits(edits)
    clearPendingEdits()
    expect(loadPendingEdits()).toBeNull()
  })

  it('returns null when schema version does not match', () => {
    window.sessionStorage.setItem(
      'prism.3d-editor-pending',
      JSON.stringify({ v: 99, json: '{}', trackFingerprint: null, racelineJson: null }),
    )
    expect(loadPendingEdits()).toBeNull()
  })

  it('returns null when json field is missing', () => {
    window.sessionStorage.setItem(
      'prism.3d-editor-pending',
      JSON.stringify({ v: 1, trackFingerprint: null, racelineJson: null }),
    )
    expect(loadPendingEdits()).toBeNull()
  })
})

describe('editorStateStorage: DrivenPathEnabled', () => {
  it('returns false when nothing is stored', () => {
    expect(loadDrivenPathEnabled()).toBe(false)
  })

  it('round-trips true', () => {
    saveDrivenPathEnabled(true)
    expect(loadDrivenPathEnabled()).toBe(true)
  })

  it('round-trips false after true', () => {
    saveDrivenPathEnabled(true)
    saveDrivenPathEnabled(false)
    expect(loadDrivenPathEnabled()).toBe(false)
  })
})
