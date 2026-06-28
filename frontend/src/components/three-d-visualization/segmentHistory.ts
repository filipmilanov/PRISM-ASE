/** Immutable undo/redo history for segment editor operations. */

export interface SegmentSnapshot {
  /** Serialized segment overrides and selected segment index. */
  json: string
  selectedSegmentIndex: number | null
}

export interface SegmentHistoryState {
  past: SegmentSnapshot[]
  future: SegmentSnapshot[]
}

/** Fresh history with no past or future entries. */
export function clearHistory(): SegmentHistoryState {
  return { past: [], future: [] }
}

/** Push a snapshot onto the history and clear the future stack. */
export function pushHistory(
  state: SegmentHistoryState,
  snapshot: SegmentSnapshot,
): SegmentHistoryState {
  return { past: [...state.past, snapshot], future: [] }
}

/** Pop from past, push current onto future, return the restored snapshot. */
export function undoHistory(
  state: SegmentHistoryState,
  current: SegmentSnapshot,
): { history: SegmentHistoryState; restored: SegmentSnapshot } | null {
  if (state.past.length === 0) return null
  const restored = state.past[state.past.length - 1]
  return {
    history: {
      past: state.past.slice(0, -1),
      future: [current, ...state.future],
    },
    restored,
  }
}

/** Shift from future into present, push current onto past, return the restored snapshot. */
export function redoHistory(
  state: SegmentHistoryState,
  current: SegmentSnapshot,
): { history: SegmentHistoryState; restored: SegmentSnapshot } | null {
  if (state.future.length === 0) return null
  const restored = state.future[0]
  return {
    history: {
      past: [...state.past, current],
      future: state.future.slice(1),
    },
    restored,
  }
}
