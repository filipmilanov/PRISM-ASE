import type { ConeColor, ConeData } from './types'
import type { TrackPoint } from './types'
import { CONE_COLOR_YELLOW } from './ConeModels'

export type EditorState = {
  cones: ConeData[]
  selectedId: string | null
  activeColor: ConeColor
  track: TrackPoint[]
}

export type EditorCommand =
  | { type: 'setFromLive'; cones: ConeData[]; track: TrackPoint[] }
  | { type: 'select'; id: string | null }
  | { type: 'addCone'; cone: ConeData }
  | { type: 'moveCone'; id: string; x: number; y: number; z?: number }
  | { type: 'commitConeMove'; id: string; origX: number; origY: number; origZ?: number }
  | { type: 'removeCone'; id: string }
  | { type: 'setActiveColor'; color: ConeColor }
  | { type: 'setTrack'; track: TrackPoint[] }
  | { type: 'commitTrackChange'; prevTrack: TrackPoint[] }

export type HistoryState = {
  past: EditorState[]
  present: EditorState
  future: EditorState[]
}

export function initialHistory(): HistoryState {
  return {
    past: [],
    present: { cones: [], selectedId: null, activeColor: CONE_COLOR_YELLOW, track: [] },
    future: [],
  }
}

export function resetHistory(cones: ConeData[], track: TrackPoint[]): HistoryState {
  return {
    past: [],
    present: { cones, selectedId: null, activeColor: CONE_COLOR_YELLOW, track },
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
      return push(history, { ...s, cones: cmd.cones, track: cmd.track, selectedId: nextSelectedId })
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
      // No undo.
      const idx = s.cones.findIndex((c) => c.id === cmd.id)
      if (idx < 0) return history
      const cone = s.cones[idx]!
      const nextCones = [...s.cones]
      nextCones[idx] = { ...cone, x: cmd.x, y: cmd.y, z: cmd.z ?? cone.z, source: 'manual' }
      return { ...history, present: { ...s, cones: nextCones } }
    }

    case 'commitConeMove': {
      const idx = s.cones.findIndex((c) => c.id === cmd.id)
      if (idx < 0) return history
      // Pre-drag state.
      const cone = s.cones[idx]!
      const origCone = { ...cone, x: cmd.origX, y: cmd.origY, z: cmd.origZ ?? cone.z }
      const prevCones = [...s.cones]
      prevCones[idx] = origCone
      const prevState: EditorState = { ...s, cones: prevCones }
      return push({ ...history, present: prevState }, s)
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

    case 'setTrack':
      // No undo.
      return { ...history, present: { ...s, track: cmd.track } }

    case 'commitTrackChange': {
      const prevState: EditorState = { ...s, track: cmd.prevTrack }
      return push({ ...history, present: prevState }, s)
    }
  }
}
