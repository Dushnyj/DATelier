import { historyReducer, initial, type History, type Action } from './history.ts'
import { same, type Row } from './model.ts'
import type { DocumentFile } from './files.ts'
import {
  compatible,
  isTextDocument,
  isStructuredDocument,
  sameText,
  type EditableDocument,
  type TextDocumentFile,
  type StructuredDocumentFile,
} from './documents.ts'
import type { TextRow } from './textTable.ts'
import { sameStructured, type StructuredRow } from './structuredTable.ts'

export type DonorOrigin = 'local' | 'catalog' | 'session'
type SessionData<D, R extends { id: number | string }, K> = {
  key: string
  kind: K
  file: D
  history: History<R>
  donor?: D
  donorOrigin?: DonorOrigin
}
export type SystemSession = SessionData<DocumentFile, Row, 'systemmsg'>
export type TextSession = SessionData<TextDocumentFile, TextRow, 'text'>
export type StructuredSession = SessionData<StructuredDocumentFile, StructuredRow, 'structured'>
export type Session = SystemSession | TextSession | StructuredSession
export const DEFAULT = 'systemmsg-e.dat'
export function session(key: string, file: DocumentFile): SystemSession
export function session(key: string, file: TextDocumentFile): TextSession
export function session(key: string, file: StructuredDocumentFile): StructuredSession
export function session(key: string, file: EditableDocument): Session
export function session(key: string, file: EditableDocument): Session {
  if (isStructuredDocument(file)) return { key, kind: 'structured', file, history: initial(file.rows) }
  if (isTextDocument(file)) return { key, kind: 'text', file, history: initial(file.rows) }
  return { key, kind: 'systemmsg', file, history: initial(file.rows) }
}
export function unsaved({ rows, saved }: History | History<TextRow> | History<StructuredRow>) {
  return (
    rows !== saved &&
    (rows.length !== saved.length ||
      rows.some((r, i) => {
        const prev = saved[i]
        if (r === prev) return false
        if (!prev) return true
        if ('values' in r) return !('values' in prev) || !sameStructured(r, prev)
        if ('text' in r) return !('text' in prev) || !sameText(r, prev)
        return 'text' in prev || 'values' in prev || !same(r, prev)
      }))
  )
}
export interface Workspace {
  active: string
  sessions: Session[]
}
type SharedAction = Extract<Action, { type: 'save' | 'undo' | 'redo' }>
export type Command =
  | { kind: 'switch'; key: string }
  | { kind: 'add'; data: Session }
  | { kind: 'close'; key: string }
  | { kind: 'compare'; key: string; donor: EditableDocument; origin: DonorOrigin }
  | { kind: 'edit'; key: string; action: Action }
  | { kind: 'text-edit'; key: string; action: Action<TextRow> }
  | { kind: 'structured-edit'; key: string; action: Action<StructuredRow> }
  | { kind: 'history'; key: string; action: SharedAction }

export function snapshot(s: Session): EditableDocument {
  // All reducers and editors replace records and cell values immutably. The
  // separate array pins the snapshot without duplicating megabytes of strings.
  if (s.kind === 'structured') return { ...s.file, rows: s.history.rows.slice() }
  if (s.kind === 'text') return { ...s.file, rows: s.history.rows.map((r) => ({ ...r })) }
  return { ...s.file, rows: s.history.rows.map((r) => ({ ...r })) }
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
            if (s.kind === 'structured' && isStructuredDocument(cmd.donor))
              return { ...s, donor: cmd.donor, donorOrigin: cmd.origin }
            if (s.kind === 'text' && isTextDocument(cmd.donor))
              return { ...s, donor: cmd.donor, donorOrigin: cmd.origin }
            if (s.kind === 'systemmsg' && !isTextDocument(cmd.donor) && !isStructuredDocument(cmd.donor))
              return { ...s, donor: cmd.donor, donorOrigin: cmd.origin }
          } else if (
            s.kind === 'structured' &&
            (cmd.kind === 'structured-edit' || cmd.kind === 'history')
          ) {
            return { ...s, history: historyReducer(s.history, cmd.action) }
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
