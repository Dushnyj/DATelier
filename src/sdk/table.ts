import type { Cells, Difference, Document, InputFile, OutputFile, Schema, Value } from '../sdk.ts'
import {
  documentProfile,
  isStructuredDocument,
  isTextDocument,
  makeScrydeDocument,
  readDocument,
  SCRYDE_DAT_CONTAINER,
  ProfileRequiredError,
  type EditableDocument,
  type ExportSource,
} from '../documents.ts'
import { detectDatContainer } from '../datContainer.ts'
import { blank, MAX_BYTES, validate, type Row } from '../model.ts'
import { profileForFilename, type ProfileId } from '../profiles.ts'
import { validateTextRows, type TextRow } from '../textTable.ts'
import {
  structuredKey,
  structuredValueEqual,
  validateStructuredRow,
  validateStructuredRows,
  type StructuredRow,
  type StructuredValue,
} from '../structuredTable.ts'
import { schemaFor, checkFields } from './schema.ts'
import { contextual, problem, record } from './validation.ts'

const t = (_ru: string, en: string) => en
export type RecordRow = Row | TextRow | StructuredRow
export function valuesOf(row: RecordRow): Cells {
  return 'values' in row ? row.values : row
}
function equal(a: Value, b: Value) {
  return a === b || structuredValueEqual(a as StructuredValue, b as StructuredValue)
}
export function matches(row: Cells, where: Cells) {
  return Object.keys(where).every((key) => Object.hasOwn(row, key) && equal(row[key], where[key]))
}
export function identical(a: Cells, b: Cells) {
  return Object.keys(a).length === Object.keys(b).length && matches(a, b)
}

export async function decode(input: InputFile): Promise<Table> {
  const { path, bytes, profile } = input
  const name = path.split('/').at(-1)!
  try {
    if (bytes.length > MAX_BYTES || detectDatContainer(bytes) !== SCRYDE_DAT_CONTAINER)
      throw problem('UNSUPPORTED_CONTAINER', 'open', 'Expected a GamekitData413 DAT up to 32 MiB.')
    const inferred = profileForFilename(name)
    if (profile !== undefined) {
      schemaFor(profile)
      if (inferred && inferred !== profile)
        throw problem('INCOMPATIBLE_SCHEMA', 'open', 'Explicit profile disagrees with the filename.')
    }
    const data = new Uint8Array(bytes)
    const doc = await readDocument(new File([data], name), t, profile as ProfileId | undefined)
    if (
      doc.format !== 'dat' ||
      doc.container !== SCRYDE_DAT_CONTAINER ||
      !doc.crcProfile ||
      (profile !== undefined && documentProfile(doc) !== profile)
    )
      throw problem('INCOMPATIBLE_SCHEMA', 'open', 'Input does not match the requested DAT profile.')
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
    const sha256 = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
    return new Table(path, doc, sha256)
  } catch (error) {
    if (error instanceof ProfileRequiredError)
      throw problem('PROFILE_REQUIRED', 'open', 'Choose a profile: ' + error.candidates.join(', '), path)
    throw contextual(error, 'OPEN_FAILED', 'open', path)
  }
}

export class Table {
  readonly path: string
  readonly doc: EditableDocument
  readonly sha256: string
  readonly schema: Schema
  private index?: Map<string | number, RecordRow>
  constructor(path: string, doc: EditableDocument, sha256: string) {
    this.path = path
    this.doc = doc
    this.sha256 = sha256
    this.schema = schemaFor(documentProfile(doc))
  }

  byId(id: string | number) {
    this.index ??= new Map(this.doc.rows.map((row) => [row.id, row]))
    return this.index.get(id)
  }

  // SystemMsg contains non-serialized defaults for a different layout. Never expose them as DAT fields.
  cells(row: RecordRow): Cells {
    const values = valuesOf(row)
    if (this.schema.kind !== 'systemmsg') return values
    return Object.fromEntries(this.schema.fields.map(({ key }) => [key, values[key]]))
  }

  document(): Document {
    return {
      path: this.path,
      profile: this.schema.profile,
      schema: structuredClone(this.schema),
      container: SCRYDE_DAT_CONTAINER,
      crcProfile: this.doc.crcProfile!,
      sha256: this.sha256,
      rowCount: this.doc.rows.length,
      select: (where = {}, options = {}) => {
        const { offset = 0, limit = this.doc.rows.length } = options
        if (![offset, limit].every((n) => Number.isSafeInteger(n) && n >= 0))
          throw problem('INVALID_RANGE', 'select', 'Expected non-negative integer range.', this.path)
        try {
          return this.find(where, limit, offset).map((row) => structuredClone(this.cells(row)))
        } catch (error) {
          throw contextual(error, 'INVALID_SELECTOR', 'select', this.path)
        }
      },
    }
  }

  find(where: Cells, limit: number, offset = 0) {
    if (!record(where)) throw problem('INVALID_SELECTOR', 'select', 'Expected a field-value selector.')
    checkFields(this.schema, where, 'select')
    if (!limit) return []
    let candidates: readonly RecordRow[] = this.doc.rows
    if (this.schema.keyFields.length && this.schema.keyFields.every((k) => Object.hasOwn(where, k))) {
      const id = isStructuredDocument(this.doc)
        ? structuredKey(this.doc.profile, where as StructuredRow['values'])
        : (where.id as number)
      const row = this.byId(id)
      candidates = row ? [row] : []
    }
    const result: RecordRow[] = []
    for (const row of candidates) {
      if (!matches(valuesOf(row), where)) continue
      if (offset > 0) {
        offset--
        continue
      }
      result.push(row)
      if (result.length >= limit) break
    }
    return result
  }

  makeRow(cells: Cells): RecordRow {
    const doc = this.doc
    if (isStructuredDocument(doc)) {
      const values = cells as StructuredRow['values']
      const row = { id: structuredKey(doc.profile, values), values }
      validateStructuredRow(row, doc.profile, t)
      return row
    }
    if (isTextDocument(doc)) {
      const row = cells as TextRow
      validateTextRows([row], t)
      return row
    }
    const row = { ...blank(cells.id as number), ...cells } as Row
    validate([row], doc.layout, t)
    return row
  }

  source(rows: RecordRow[]): ExportSource {
    const doc = this.doc
    if (isStructuredDocument(doc)) {
      validateStructuredRows(rows as StructuredRow[], doc.profile, t)
      return { kind: 'structured', doc, rows: rows as StructuredRow[] }
    }
    if (isTextDocument(doc)) {
      validateTextRows(rows as TextRow[], t)
      return { kind: 'text', doc, rows: rows as TextRow[] }
    }
    validate(rows as Row[], doc.layout, t)
    return { kind: 'systemmsg', doc, rows: rows as Row[] }
  }

  difference(before?: RecordRow, after?: RecordRow): Difference | undefined {
    const a = before ? this.cells(before) : null
    const b = after ? this.cells(after) : null
    const fields = this.schema.fields.map((f) => f.key).filter((key) => !a || !b || !equal(a[key], b[key]))
    if (fields.length) return { before: structuredClone(a), after: structuredClone(b), fields }
  }

  compare(other: Table) {
    if (this.schema.profile !== other.schema.profile)
      throw problem('INCOMPATIBLE_SCHEMA', 'compare', 'Compare documents of one profile.', other.path)
    if (this.schema.fields.some((f) => f.virtual))
      throw problem(
        'UNSTABLE_KEY',
        'compare',
        'No stable physical key for comparing these documents.',
        other.path,
      )
    const changes: Difference[] = []
    for (const row of this.doc.rows) {
      const difference = this.difference(row, other.byId(row.id))
      if (difference) changes.push(difference)
    }
    for (const row of other.doc.rows) {
      if (!this.byId(row.id)) changes.push(this.difference(undefined, row)!)
    }
    return changes
  }

  async encode(source: ExportSource): Promise<OutputFile> {
    let bytes: Uint8Array
    try {
      bytes = await makeScrydeDocument(source, 'dat', t)
    } catch (error) {
      throw contextual(error, 'BUILD_FAILED', 'build', this.path)
    }
    try {
      const out = await decode({ path: this.path, bytes, profile: this.schema.profile })
      if (
        out.doc.crcProfile !== this.doc.crcProfile ||
        out.doc.rows.length !== source.rows.length ||
        source.rows.some((row, i) => !identical(valuesOf(row), valuesOf(out.doc.rows[i])))
      )
        throw Error('Reopened DAT differs from the planned records, order or CRC profile.')
      return { path: this.path, bytes }
    } catch (error) {
      throw problem(
        'VERIFY_FAILED',
        'verify',
        error instanceof Error ? error.message : String(error),
        this.path,
      )
    }
  }
}
