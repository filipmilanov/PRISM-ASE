import { describe, it, expect } from 'vitest'
import {
  clearHistory,
  pushHistory,
  undoHistory,
  redoHistory,
} from '@/components/three-d-visualization/segmentHistory'
import type { SegmentSnapshot } from '@/components/three-d-visualization/segmentHistory'

const snap = (json: string, i: number | null = null): SegmentSnapshot => ({
  json,
  selectedSegmentIndex: i,
})

describe('segmentHistory: clearHistory', () => {
  it('returns empty past and future', () => {
    const h = clearHistory()
    expect(h.past).toEqual([])
    expect(h.future).toEqual([])
  })
})

describe('segmentHistory: pushHistory', () => {
  it('appends snapshot to past', () => {
    const h = pushHistory(clearHistory(), snap('a'))
    expect(h.past).toEqual([snap('a')])
  })

  it('clears future when a new snapshot is pushed', () => {
    const h0 = { past: [snap('a')], future: [snap('b')] }
    const h1 = pushHistory(h0, snap('c'))
    expect(h1.future).toEqual([])
  })

  it('accumulates multiple pushes in order', () => {
    let h = clearHistory()
    h = pushHistory(h, snap('a', 0))
    h = pushHistory(h, snap('b', 1))
    h = pushHistory(h, snap('c', 2))
    expect(h.past).toEqual([snap('a', 0), snap('b', 1), snap('c', 2)])
  })

  it('does not mutate the original state', () => {
    const h0 = clearHistory()
    pushHistory(h0, snap('a'))
    expect(h0.past).toEqual([])
  })
})

describe('segmentHistory: undoHistory', () => {
  it('returns null when past is empty', () => {
    expect(undoHistory(clearHistory(), snap('x'))).toBeNull()
  })

  it('restores the most recent past entry', () => {
    const h = pushHistory(pushHistory(clearHistory(), snap('a')), snap('b'))
    const result = undoHistory(h, snap('c'))
    expect(result!.restored).toEqual(snap('b'))
  })

  it('removes the restored entry from past', () => {
    const h = pushHistory(pushHistory(clearHistory(), snap('a')), snap('b'))
    const result = undoHistory(h, snap('c'))
    expect(result!.history.past).toEqual([snap('a')])
  })

  it('prepends current to the future stack', () => {
    const h = pushHistory(clearHistory(), snap('a'))
    const result = undoHistory(h, snap('current'))
    expect(result!.history.future).toEqual([snap('current')])
  })

  it('preserves existing future entries after the newly prepended current', () => {
    const h = { past: [snap('a')], future: [snap('b')] }
    const result = undoHistory(h, snap('current'))
    expect(result!.history.future).toEqual([snap('current'), snap('b')])
  })
})

describe('segmentHistory: redoHistory', () => {
  it('returns null when future is empty', () => {
    expect(redoHistory(clearHistory(), snap('x'))).toBeNull()
  })

  it('restores the first future entry', () => {
    const h = { past: [], future: [snap('a'), snap('b')] }
    const result = redoHistory(h, snap('current'))
    expect(result!.restored).toEqual(snap('a'))
  })

  it('appends current to the past stack', () => {
    const h = { past: [snap('x')], future: [snap('a')] }
    const result = redoHistory(h, snap('current'))
    expect(result!.history.past).toEqual([snap('x'), snap('current')])
  })

  it('removes the restored entry from future', () => {
    const h = { past: [], future: [snap('a'), snap('b')] }
    const result = redoHistory(h, snap('current'))
    expect(result!.history.future).toEqual([snap('b')])
  })

  it('full undo/redo round-trip restores original state', () => {
    let h = clearHistory()
    h = pushHistory(h, snap('a'))
    h = pushHistory(h, snap('b'))

    // Undo: current display is 'c', restored = 'b'
    const undone = undoHistory(h, snap('c'))!
    expect(undone.restored).toEqual(snap('b'))

    // Redo from the undo result: current display is 'b', restored = 'c'
    const redone = redoHistory(undone.history, undone.restored)!
    expect(redone.restored).toEqual(snap('c'))
    expect(redone.history.past).toEqual([snap('a'), snap('b')])
    expect(redone.history.future).toEqual([])
  })
})
