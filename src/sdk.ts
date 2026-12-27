/** Public, data-only ESM contract. No UI, filesystem or codec internals in the declarations. */
import { makeWorkspace } from './sdk/workspace.ts'
import { schemaFor } from './sdk/schema.ts'
import { checkedRecipe, problem, hasDiagnostic } from './sdk/validation.ts'
import { profileIds } from './profiles.ts'

export type Value =
  | string
  | number
  | boolean
  | null
  | { bits: number }
  | { text: string; mode: 'a' | 'u'; terminated: boolean }
  | Value[]
export type Cells = Record<string, Value>
export interface OutputFile {
  path: string
  bytes: Uint8Array
}
export interface InputFile extends OutputFile {
  profile?: string
}
export interface Field {
  key: string
  kind:
    | 'uint'
    | 'int'
    | 'byte'
    | 'unicode'
    | 'ascf'
    | 'bytes'
    | 'unicodeList'
    | 'rgb'
    | 'float'
    | 'intList'
    | 'uintList'
    | 'byteList'
    | 'floatList'
    | 'tupleList'
    | 'text'
    | 'mode'
    | 'boolean'
  length?: number
  items?: readonly Field[]
  virtual?: boolean
  when?: { key: string; equals: number } | { key: string; length: number }
}
export interface Schema {
  profile: string
  kind: 'structured' | 'systemmsg' | 'text'
  fields: readonly Field[]
  keyFields: readonly string[]
  fixedRows?: number
  canResize: boolean
}
export interface Document {
  path: string
  profile: string
  schema: Schema
  rowCount: number
  container: 'GamekitData413'
  crcProfile: 'GamekitData413' | 'Lineage2Ver413'
  sha256: string
  /** No selector means read all. Returned values are detached from this snapshot. */
  select(where?: Cells, options?: { offset?: number; limit?: number }): Cells[]
}
export interface Expected {
  file: string
  kind: 'add' | 'update' | 'delete'
  profile: string
  sha256: string
  /** Original full row, or absence for an add. */
  before: Cells | null
  /** Exact selector, or the physical key of the inserted row. */
  where: Cells
}
type OperationBase = { id: string; file: string; enabled?: boolean; expected?: Expected }
export type Operation = OperationBase &
  (
    | { kind: 'add'; values: Cells }
    | { kind: 'update'; where: Cells; values: Cells }
    | { kind: 'delete'; where: Cells }
  )
export interface Recipe {
  version: 1
  operations: Operation[]
}
export type Stage =
  'input' | 'open' | 'recipe' | 'select' | 'compatibility' | 'validate' | 'build' | 'verify' | 'compare'
export interface Diagnostic {
  code: string
  stage: Stage
  file: string | null
  operation: string | null
  severity: 'info' | 'warning' | 'error'
  message: string
}
export interface Difference {
  before: Cells | null
  after: Cells | null
  fields: string[]
}
export interface Change extends Difference {
  file: string
  operation: string
}
export interface Report {
  ok: boolean
  diagnostics: Diagnostic[]
  changes: Change[]
}
export interface Preflight {
  report: Report
  pinned: Recipe
}
export interface BuildResult {
  report: Report
  outputs: OutputFile[]
}
export interface CheckOptions {
  requirePinned?: boolean
}
export interface BuildOptions extends CheckOptions {
  mode?: 'atomic' | 'independent'
}
export interface Workspace {
  open(path: string): Promise<Document>
  compare(before: string, after: string): Promise<Difference[]>
  preflight(recipe: Recipe, options?: CheckOptions): Promise<Preflight>
  preview(recipe: Recipe, options?: CheckOptions): Promise<Report>
  build(recipe: Recipe, options?: BuildOptions): Promise<BuildResult>
  /** Independent file transactions, in first appearance order. */
  buildEach(recipe: Recipe, options?: CheckOptions): AsyncIterable<BuildResult>
  /** Force a re-encode and verify the whole file even without edits. */
  roundTrip(path: string): Promise<OutputFile>
}
export function createWorkspace(files: readonly InputFile[]): Workspace {
  return makeWorkspace(files)
}
export function getSchema(profile: string): Schema {
  return structuredClone(schemaFor(profile))
}
export function listSchemas(): Schema[] {
  return profileIds.map(getSchema)
}
export function isSdkError(error: unknown): error is Error & { diagnostic: Diagnostic } {
  return hasDiagnostic(error)
}
export function serializeRecipe(recipe: Recipe): string {
  return JSON.stringify(checkedRecipe(recipe), null, 2)
}
export function parseRecipe(json: string): Recipe {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw problem('INVALID_RECIPE', 'recipe', 'Expected JSON.')
  }
  return checkedRecipe(value)
}
