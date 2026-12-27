import type {
  BuildResult,
  CheckOptions,
  Expected,
  InputFile,
  Operation,
  Recipe,
  Report,
  Workspace,
} from '../sdk.ts'
import { checkFields } from './schema.ts'
import { decode, identical, type RecordRow, type Table } from './table.ts'
import { checkedOptions, checkedRecipe, checkPath, contextual, problem } from './validation.ts'

function empty(): BuildResult {
  return { report: { ok: true, diagnostics: [], changes: [] }, outputs: [] }
}
function issue(report: Report, error: unknown, file: string, operation: string | null = null) {
  const { diagnostic } = contextual(error, 'INVALID_VALUE', 'validate', file)
  report.ok = false
  report.diagnostics.push({ ...diagnostic, operation })
}
function info(
  report: Report,
  op: Operation,
  code: 'DISABLED' | 'SOURCE_CHANGED' | 'UNCHANGED',
  message: string,
) {
  report.diagnostics.push({
    code,
    stage: code === 'DISABLED' ? 'recipe' : 'compatibility',
    file: op.file,
    operation: op.id,
    severity: code === 'SOURCE_CHANGED' ? 'warning' : 'info',
    message,
  })
}

// Resolve every operation against the original. Never match a row added or changed by a previous operation.
function plan(table: Table, op: Operation, options: CheckOptions, report: Report) {
  const { schema, sha256 } = table
  const pin = op.expected
  if (options.requirePinned && !pin)
    throw problem('PIN_REQUIRED', 'compatibility', 'Run preflight and review the active operation first.')
  if (pin && (pin.file !== op.file || pin.kind !== op.kind))
    throw problem(
      'TARGET_CHANGED',
      'compatibility',
      'The target file or operation kind changed after preflight.',
    )
  if (pin && pin.profile !== schema.profile)
    throw problem('INCOMPATIBLE_SCHEMA', 'compatibility', 'The original table profile changed.')
  if (op.kind !== 'update' && !schema.canResize)
    throw problem('FIXED_ROWS', 'validate', 'This table cannot safely add or delete records.')
  if (op.kind !== 'delete') checkFields(schema, op.values, op.kind)
  const where =
    op.kind === 'add' ? Object.fromEntries(schema.keyFields.map((key) => [key, op.values[key]])) : op.where
  if (pin && !identical(where, pin.where))
    throw problem('TARGET_CHANGED', 'compatibility', 'The selector changed after preflight.')
  let before: RecordRow | undefined, after: RecordRow | undefined
  if (op.kind === 'add') {
    after = table.makeRow(op.values)
    if (table.byId(after.id)) throw problem('DUPLICATE_KEY', 'select', 'This record already exists.')
  } else {
    const rows = table.find(where, 2)
    if (!rows.length) throw problem('TARGET_NOT_FOUND', 'select', 'No record matches the selector.')
    if (rows.length !== 1)
      throw problem('AMBIGUOUS_TARGET', 'select', 'Multiple records match the selector.')
    before = rows[0]
    const original = table.cells(before)
    if (pin && (!pin.before || !identical(original, pin.before)))
      throw problem(
        'TARGET_CHANGED',
        'compatibility',
        'A field of the selected record changed after preflight.',
      )
    if (op.kind === 'update') after = table.makeRow({ ...original, ...op.values })
  }
  if (pin && sha256 !== pin.sha256)
    info(
      report,
      op,
      'SOURCE_CHANGED',
      'The source bytes changed; the selected record or absence still matches.',
    )
  const expected: Expected = pin ?? {
    file: op.file,
    kind: op.kind,
    profile: schema.profile,
    sha256,
    where: structuredClone(where),
    before: before ? table.cells(before) : null,
  }
  return { before, after, expected }
}

async function runFile(
  open: (path: string) => Promise<Table>,
  file: string,
  group: Operation[],
  options: CheckOptions,
  write: boolean,
): Promise<BuildResult> {
  const result = empty()
  const { report } = result
  const active = group.filter((op) => op.enabled !== false)
  for (const op of group) if (op.enabled === false) info(report, op, 'DISABLED', 'Operation disabled.')
  if (!active.length) return result

  let table: Table
  try {
    table = await open(file)
  } catch (error) {
    for (const op of active) issue(report, error, file, op.id)
    return result
  }

  const affected = new Map<string | number, Operation>()
  const edits = new Map<RecordRow, RecordRow | undefined>()
  const additions: RecordRow[] = []
  const pins = new Map<Operation, Expected>()
  for (const op of active) {
    try {
      const { before, after, expected } = plan(table, op, options, report)
      const key = (before ?? after!).id
      const previous = affected.get(key)
      if (previous) throw problem('CONFLICT', 'validate', 'Record already targeted by ' + previous.id + '.')
      affected.set(key, op)
      if (before) edits.set(before, after)
      else additions.push(after!)
      pins.set(op, expected)
      const change = table.difference(before, after)
      if (change) report.changes.push({ ...change, file, operation: op.id })
      else info(report, op, 'UNCHANGED', 'Requested values already match.')
    } catch (error) {
      issue(report, error, file, op.id)
    }
  }
  if (!report.ok) return result
  try {
    const rows: RecordRow[] = []
    for (const row of table.doc.rows) {
      const next = edits.has(row) ? edits.get(row) : row
      if (next) rows.push(next)
    }
    for (const row of additions) rows.push(row)
    const source = table.source(rows)
    if (write) result.outputs.push(await table.encode(source))
    for (const [op, pin] of pins) op.expected = pin
  } catch (error) {
    issue(report, error, file)
  }
  return result
}

export function makeWorkspace(files: readonly InputFile[]): Workspace {
  const originals = new Map<string, InputFile>()
  const paths = new Set<string>()
  for (const { path, bytes, profile } of files) {
    checkPath(path)
    const normalized = path.normalize().toLowerCase()
    if (paths.has(normalized)) throw problem('DUPLICATE_FILE', 'input', 'Duplicate DAT path.', path)
    if (!(bytes instanceof Uint8Array))
      throw problem('INVALID_BYTES', 'input', 'Expected Uint8Array.', path)
    paths.add(normalized)
    originals.set(path, { path, bytes: new Uint8Array(bytes), profile })
  }
  async function open(path: string) {
    const input = originals.get(path)
    if (!input) throw problem('FILE_NOT_FOUND', 'open', 'No such DAT in this workspace.', path)
    return decode(input)
  }
  async function* each(recipe: Recipe, options: CheckOptions, write: boolean) {
    const groups = new Map<string, Operation[]>()
    for (const op of recipe.operations) {
      if (!groups.has(op.file)) groups.set(op.file, [])
      groups.get(op.file)!.push(op)
    }
    for (const [file, group] of groups) yield await runFile(open, file, group, options, write)
  }
  async function run(recipe: Recipe, options: CheckOptions, write: boolean) {
    const result = empty()
    for await (const part of each(recipe, options, write)) {
      result.report.ok &&= part.report.ok
      result.report.diagnostics.push(...part.report.diagnostics)
      result.report.changes.push(...part.report.changes)
      result.outputs.push(...part.outputs)
    }
    return result
  }
  return {
    async open(path) {
      return (await open(path)).document()
    },
    async compare(before, after) {
      return (await open(before)).compare(await open(after))
    },
    async roundTrip(path) {
      const table = await open(path)
      return table.encode(table.source([...table.doc.rows]))
    },
    async preflight(recipe, options = {}) {
      const pinned = checkedRecipe(recipe)
      const { report } = await run(pinned, checkedOptions(options), false)
      return { pinned, report }
    },
    async preview(recipe, options = {}) {
      return (await run(checkedRecipe(recipe), checkedOptions(options), false)).report
    },
    async build(recipe, options = {}) {
      const snapshot = checkedOptions(options, true)
      const result = await run(checkedRecipe(recipe), snapshot, true)
      if (!result.report.ok && snapshot.mode !== 'independent') result.outputs = []
      return result
    },
    buildEach(recipe, options = {}) {
      return each(checkedRecipe(recipe), checkedOptions(options), true)
    },
  }
}
