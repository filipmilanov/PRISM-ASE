import type { ConeColor, ConeData } from './types'

export type EditorState = {
  cones: ConeData[]
  selectedId: string | null
  activeColor: ConeColor
}

export type EditorCommand =
  | { type: 'setFromLive'; cones: ConeData[] }
  | { type: 'select'; id: string | null }
  | { type: 'addCone'; cone: ConeData }
  | { type: 'moveCone'; id: string; x: number; y: number; z?: number }
  | { type: 'removeCone'; id: string }
  | { type: 'setActiveColor'; color: ConeColor }

export type HistoryState = {
  past: EditorState[]
  present: EditorState
  future: EditorState[]
}

export function initialHistory(): HistoryState {
  return {
    past: [],
    present: { cones: [], selectedId: null, activeColor: 1 },
    future: [],
  }
}

export function resetHistory(cones: ConeData[]): HistoryState {
  return {
    past: [],
    present: { cones, selectedId: null, activeColor: 1 },
    future: [],
  }
}

function push(history: HistoryState, next: EditorState): HistoryState {
  return {
    past: [...history.past, history.present],
    present: next,
    future: [],
  }
}

export function undo(history: HistoryState): HistoryState {
  const prev = history.past.at(-1)
  if (!prev) return history
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future],
  }
}

export function redo(history: HistoryState): HistoryState {
  const next = history.future[0]
  if (!next) return history
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  }
}

export function apply(history: HistoryState, cmd: EditorCommand): HistoryState {
  const s = history.present

  switch (cmd.type) {
    case 'setFromLive': {
      const hasManual = s.cones.some((c) => c.source === 'manual')
      if (hasManual) return history
      const nextSelectedId =
        s.selectedId && cmd.cones.some((c) => c.id === s.selectedId) ? s.selectedId : null
      return push(history, { ...s, cones: cmd.cones, selectedId: nextSelectedId })
    }

    case 'select':
      return { ...history, present: { ...s, selectedId: cmd.id } }

    case 'setActiveColor':
      return { ...history, present: { ...s, activeColor: cmd.color } }

    case 'addCone': {
      const nextCones = [...s.cones, cmd.cone]
      return push(history, { ...s, cones: nextCones, selectedId: cmd.cone.id })
    }

    case 'moveCone': {
      const idx = s.cones.findIndex((c) => c.id === cmd.id)
      if (idx < 0) return history
      const cone = s.cones[idx]!
      const moved: ConeData = { ...cone, x: cmd.x, y: cmd.y, z: cmd.z ?? cone.z, source: 'manual' }
      const nextCones = [...s.cones]
      nextCones[idx] = moved
      return push(history, { ...s, cones: nextCones })
    }

    case 'removeCone': {
      const nextCones = s.cones.filter((c) => c.id !== cmd.id)
      if (nextCones.length === s.cones.length) return history
      const keepSelected = s.selectedId && s.selectedId !== cmd.id
      const nextSelectedId =
        keepSelected && nextCones.some((c) => c.id === s.selectedId)
          ? s.selectedId
          : (nextCones.at(-1)?.id ?? null)
      return push(history, { ...s, cones: nextCones, selectedId: nextSelectedId })
    }
  }
}
