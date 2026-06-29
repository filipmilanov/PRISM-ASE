import { describe, it, expect } from 'vitest'
import {
  apply,
  initialHistory,
  resetHistory,
  undo,
  redo,
  type HistoryState,
} from '@/components/cone-map/editorReducer'
import type { ConeData } from '@/components/cone-map/types'

// Helpers -------------------------------------------------------------------

function cone(id: string, overrides: Partial<ConeData> = {}): ConeData {
  return { id, x: 0, y: 0, color: 1, source: 'live', ...overrides }
}

function historyWith(cones: ConeData[]): HistoryState {
  return resetHistory(cones)
}

// Tests ---------------------------------------------------------------------

describe('cone-map editorReducer', () => {
  it('starts empty with yellow as the active color', () => {
    const h = initialHistory()
    expect(h.present.cones).toEqual([])
    expect(h.present.selectedId).toBeNull()
    expect(h.present.activeColor).toBe(1)
    expect(h.past).toEqual([])
    expect(h.future).toEqual([])
  })

  describe('addCone', () => {
    it('appends a cone and selects it', () => {
      const h = apply(initialHistory(), { type: 'addCone', cone: cone('a') })
      expect(h.present.cones.map((c) => c.id)).toEqual(['a'])
      expect(h.present.selectedId).toBe('a')
    })

    it('is undoable and redoable', () => {
      const added = apply(initialHistory(), { type: 'addCone', cone: cone('a') })
      const undone = undo(added)
      expect(undone.present.cones).toEqual([])
      const redone = redo(undone)
      expect(redone.present.cones.map((c) => c.id)).toEqual(['a'])
    })
  })

  describe('moveCone', () => {
    it('updates the position and flags the cone as manually edited', () => {
      const start = historyWith([cone('a', { x: 1, y: 2, source: 'live' })])
      const moved = apply(start, { type: 'moveCone', id: 'a', x: 5, y: 6 })
      expect(moved.present.cones[0]).toMatchObject({ x: 5, y: 6, source: 'manual' })
    })

    it('is a no-op for an unknown id (no new history entry)', () => {
      const start = historyWith([cone('a')])
      const result = apply(start, { type: 'moveCone', id: 'ghost', x: 9, y: 9 })
      expect(result).toBe(start)
    })
  })

  describe('removeCone', () => {
    it('removes the cone and falls back to selecting the last remaining one', () => {
      const start = historyWith([cone('a'), cone('b'), cone('c')])
      const removed = apply(start, { type: 'removeCone', id: 'b' })
      expect(removed.present.cones.map((c) => c.id)).toEqual(['a', 'c'])
      expect(removed.present.selectedId).toBe('c')
    })

    it('keeps the current selection when a different cone is removed', () => {
      const selected = apply(historyWith([cone('a'), cone('b')]), { type: 'select', id: 'a' })
      const removed = apply(selected, { type: 'removeCone', id: 'b' })
      expect(removed.present.selectedId).toBe('a')
    })

    it('is a no-op for an unknown id', () => {
      const start = historyWith([cone('a')])
      expect(apply(start, { type: 'removeCone', id: 'ghost' })).toBe(start)
    })
  })

  describe('setFromLive', () => {
    it('replaces cones while no manual edits exist', () => {
      const start = historyWith([cone('a', { source: 'live' })])
      const next = apply(start, { type: 'setFromLive', cones: [cone('x'), cone('y')] })
      expect(next.present.cones.map((c) => c.id)).toEqual(['x', 'y'])
    })

    it('is ignored once the user has manually edited a cone (no clobbering edits)', () => {
      const edited = apply(historyWith([cone('a')]), { type: 'moveCone', id: 'a', x: 3, y: 3 })
      const result = apply(edited, { type: 'setFromLive', cones: [cone('fresh')] })
      expect(result).toBe(edited)
    })

    it('drops a stale selection that is absent from the new live set', () => {
      const selected = apply(historyWith([cone('a')]), { type: 'select', id: 'a' })
      const next = apply(selected, { type: 'setFromLive', cones: [cone('b')] })
      expect(next.present.selectedId).toBeNull()
    })
  })

  describe('select / setActiveColor', () => {
    it('selection and color changes do not create undo history', () => {
      const selected = apply(historyWith([cone('a')]), { type: 'select', id: 'a' })
      expect(selected.past).toHaveLength(0)
      const colored = apply(selected, { type: 'setActiveColor', color: 2 })
      expect(colored.present.activeColor).toBe(2)
      expect(colored.past).toHaveLength(0)
    })
  })

  describe('undo / redo guards', () => {
    it('undo at the start of history is a no-op', () => {
      const h = initialHistory()
      expect(undo(h)).toBe(h)
    })

    it('redo with no future is a no-op', () => {
      const h = initialHistory()
      expect(redo(h)).toBe(h)
    })

    it('a new action after undo clears the redo stack', () => {
      const a = apply(initialHistory(), { type: 'addCone', cone: cone('a') })
      const b = apply(a, { type: 'addCone', cone: cone('b') })
      const undone = undo(b)
      const diverged = apply(undone, { type: 'addCone', cone: cone('c') })
      expect(diverged.future).toEqual([])
      expect(diverged.present.cones.map((c) => c.id)).toEqual(['a', 'c'])
    })
  })
})
