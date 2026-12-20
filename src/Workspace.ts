import { historyReducer, initial, type History, type Action } from './history.ts'
import { same, type Row } from './model.ts'
import type { DocumentFile } from './files.ts'
import {
  compatible,
  isTextDocument,
  sameText,
  type EditableDocument,
  type TextDocumentFile,
} from './documents.ts'
import type { TextRow } from './textTable.ts'

export type DonorOrigin = 'local' | 'catalog' | 'session'
type SessionData<D, R, K> = {
  key: string
  kind: K
  file: D
  history: History<R>
  donor?: D
  donorOrigin?: DonorOrigin
}
export type SystemSession = SessionData<DocumentFile, Row, 'systemmsg'>
export type TextSession = SessionData<TextDocumentFile, TextRow, 'text'>
export type Session = SystemSession | TextSession
export const DEFAULT = 'systemmsg-e.dat'
export function session(key: string, file: DocumentFile): SystemSession
export function session(key: string, file: TextDocumentFile): TextSession
export function session(key: string, file: EditableDocument): Session
export function session(key: string, file: EditableDocument): Session {
  return isTextDocument(file)
    ? { key, kind: 'text', file, history: initial(file.rows) }
    : { key, kind: 'systemmsg', file, history: initial(file.rows) }
}
export function unsaved({ rows, saved }: History | History<TextRow>) {
  return (
    rows !== saved &&
    (rows.length !== saved.length ||
      rows.some((r, i) => {
        const prev = saved[i]
        return 'text' in r
          ? !prev || !('text' in prev) || !sameText(r, prev)
          : !prev || 'text' in prev || !same(r, prev)
      }))
  )
}
export interface Workspace {
  active: string
  sessions: Session[]
}
type SharedAction = Extract<Action, { type: 'select' | 'save' | 'undo' | 'redo' }>
export type Command =
  | { kind: 'switch'; key: string }
  | { kind: 'add'; data: Session }
  | { kind: 'close'; key: string }
  | { kind: 'compare'; key: string; donor: EditableDocument; origin: DonorOrigin }
  | { kind: 'edit'; key: string; action: Action }
  | { kind: 'text-edit'; key: string; action: Action<TextRow> }
  | { kind: 'history'; key: string; action: SharedAction }

export function snapshot(s: Session): EditableDocument {
  return s.kind === 'text'
    ? { ...s.file, rows: s.history.rows.map((r) => ({ ...r })) }
    : { ...s.file, rows: s.history.rows.map((r) => ({ ...r })) }
}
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
    default:
      return {
        ...state,
        sessions: state.sessions.map((s): Session => {
          if (s.key !== cmd.key) return s
          if (cmd.kind === 'compare') {
            if (!compatible(s.file, cmd.donor)) return s
            if (s.kind === 'text' && isTextDocument(cmd.donor))
              return { ...s, donor: cmd.donor, donorOrigin: cmd.origin }
            if (s.kind === 'systemmsg' && !isTextDocument(cmd.donor))
              return { ...s, donor: cmd.donor, donorOrigin: cmd.origin }
          } else if (s.kind === 'text' && (cmd.kind === 'text-edit' || cmd.kind === 'history')) {
            return { ...s, history: historyReducer(s.history, cmd.action) }
          } else if (s.kind === 'systemmsg' && (cmd.kind === 'edit' || cmd.kind === 'history')) {
            return { ...s, history: historyReducer(s.history, cmd.action) }
          }
          return s
        }),
      }
  }
}
