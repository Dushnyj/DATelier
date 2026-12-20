import { historyReducer, initial, type History, type Action } from './history.ts'
import { same } from './model.ts'
import type { DocumentFile } from './files.ts'

export type DonorOrigin = 'local' | 'catalog' | 'session'
export interface Session {
  key: string
  file: DocumentFile
  history: History
  donor?: DocumentFile
  donorOrigin?: DonorOrigin
}
export const DEFAULT = 'systemmsg-e.dat'
export function session(key: string, file: DocumentFile): Session {
  return { key, file, history: initial(file.rows) }
}
export function unsaved({ rows, saved }: History) {
  return rows !== saved && (rows.length !== saved.length || rows.some((r, i) => !same(r, saved[i])))
}
export interface Workspace {
  active: string
  sessions: Session[]
}
export type Command =
  | { kind: 'switch'; key: string }
  | { kind: 'add'; data: Session }
  | { kind: 'close'; key: string }
  | { kind: 'compare'; key: string; donor: DocumentFile; origin: DonorOrigin }
  | { kind: 'edit'; key: string; action: Action }
export function workspaceReducer(state: Workspace, cmd: Command): Workspace {
  switch (cmd.kind) {
    case 'switch':
      return { ...state, active: cmd.key }
    case 'add':
      return { active: cmd.data.key, sessions: [...state.sessions, cmd.data] }
    case 'close': {
      const sessions = state.sessions.filter((s) => s.key !== cmd.key)
      return {
        sessions,
        active: state.active === cmd.key ? (sessions.at(-1)?.key ?? DEFAULT) : state.active,
      }
    }
    case 'compare':
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.key === cmd.key ? { ...s, donor: cmd.donor, donorOrigin: cmd.origin } : s,
        ),
      }
    case 'edit':
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.key === cmd.key ? { ...s, history: historyReducer(s.history, cmd.action) } : s,
        ),
      }
  }
}
