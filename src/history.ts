import type { Row } from './model.ts'

type Keyed = { id: number | string }
interface Snapshot<R extends Keyed> {
  rows: R[]
  id: R['id'] | null
}
export type History<R extends Keyed = Row> = Snapshot<R> & {
  past: Snapshot<R>[]
  future: Snapshot<R>[]
  saved: R[]
  group: string
  time: number
}
export type Action<R extends Keyed = Row> =
  | { type: 'load'; rows: R[]; id?: R['id'] }
  | { type: 'select'; id: R['id'] | null }
  | { type: 'edit'; rows: R[]; id: R['id'] | null; group?: string; time?: number }
  | { type: 'save' | 'undo' | 'redo' }

export function initial<R extends Keyed>(rows: R[], id?: R['id']): History<R> {
  return { rows, id: id ?? rows[0]?.id ?? null, saved: rows, past: [], future: [], group: '', time: 0 }
}
export function historyReducer<R extends Keyed>(state: History<R>, action: Action<R>): History<R> {
  const current = { rows: state.rows, id: state.id }
  const next = { ...state, group: '', time: 0 }
  switch (action.type) {
    case 'load':
      return initial(action.rows, action.id)
    case 'save':
      return { ...next, saved: state.rows }
    case 'select':
      return { ...next, id: action.id }
    case 'undo':
      return state.past.length
        ? {
            ...next,
            ...state.past.at(-1),
            past: state.past.slice(0, -1),
            future: [current, ...state.future],
          }
        : state
    case 'redo':
      return state.future.length
        ? { ...next, ...state.future[0], future: state.future.slice(1), past: [...state.past, current] }
        : state
    case 'edit': {
      if (action.rows === state.rows) return state
      // Bound memory for large dictionaries as well as tiny samples.
      const cap = Math.min(100, Math.max(8, Math.floor(1_000_000 / Math.max(1, state.rows.length))))
      const coalesce =
        action.group && action.group === state.group && (action.time ?? 0) - state.time < 1000
      return {
        ...state,
        id: action.id,
        rows: action.rows,
        past: coalesce ? state.past : [...state.past, current].slice(-cap),
        future: [],
        group: action.group ?? '',
        time: action.time ?? 0,
      }
    }
  }
}
