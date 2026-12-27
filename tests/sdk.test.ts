import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  createScrydeDocument,
  isStructuredDocument,
  isTextDocument,
  makeScrydeDocument,
} from '../src/documents.ts'
import { createStructuredRow } from '../src/structuredTable.ts'
import { blank } from '../src/model.ts'
import {
  createWorkspace,
  getSchema,
  listSchemas,
  parseRecipe,
  serializeRecipe,
  isSdkError,
  type Recipe,
  type Operation,
  type InputFile,
  type Cells,
} from '../src/sdk.ts'

const t = (_ru: string, en: string) => en
const file = 'system/skillgrp.dat'
const text = 'system/ClassInfo-e.dat'
const where = { skill_id: 1086, skill_level: 1 }
const edit: Operation = { id: 'haste', file, kind: 'update', where, values: { is_debuff: 1 } }
const recipe = (...operations: Operation[]): Recipe => ({ version: 1, operations })
const code = (name: string) => (error: unknown) => isSdkError(error) && error.diagnostic.code === name

async function skillFile() {
  const doc = createScrydeDocument('skillgrp.dat', 'skillgrp')
  assert.ok(isStructuredDocument(doc))
  const rows = [1, 2].map((level) => createStructuredRow('skillgrp', [1086, level]))
  return { path: file, bytes: await makeScrydeDocument({ kind: 'structured', doc, rows }, 'dat', t) }
}

async function textFile() {
  const doc = createScrydeDocument('ClassInfo-e.dat', 'classinfo')
  assert.ok(isTextDocument(doc))
  const rows = [{ id: 1, text: 'One', mode: 'a' as const, terminated: true }]
  return { path: text, bytes: await makeScrydeDocument({ kind: 'text', doc, rows }, 'dat', t) }
}

const skill = await skillFile()
const label = await textFile()
const changeText: Operation = {
  id: 'name',
  file: text,
  kind: 'update',
  where: { id: 1 },
  values: { text: 'New' },
}

test('opens explicit snapshots, exposes physical keys, and selects exact typed rows without aliases', async () => {
  const bytes = Buffer.from(skill.bytes)
  const ws = createWorkspace([{ path: file, bytes }])
  bytes.fill(0)
  const doc = await ws.open(file)
  assert.equal(doc.profile, 'skillgrp')
  assert.equal(doc.rowCount, 2)
  assert.deepEqual(doc.schema.keyFields, ['skill_id', 'skill_level'])
  assert.deepEqual(getSchema('skillname').keyFields, ['id', 'level'])
  assert.equal(listSchemas().length, 52)
  assert.equal(doc.select({ skill_id: 1086 }).length, 2)
  assert.deepEqual(doc.select({ skill_id: 999 }), [])
  const row = doc.select(where)[0]
  assert.equal(row.is_debuff, 0)
  row.is_debuff = 8
  assert.equal(doc.select(where)[0].is_debuff, 0)
  assert.throws(() => doc.select({ level: 1 }), code('UNKNOWN_FIELD'))
  assert.throws(() => doc.select({ skill_id: '1086' }), code('INVALID_VALUE'))
  assert.throws(() => doc.select({ skill_id: 1.5 }), code('INVALID_VALUE'))
  assert.throws(() => doc.select([] as unknown as Cells), code('INVALID_SELECTOR'))
})

test('preflight pins the entire row, preview and verified build start from the original each time', async () => {
  const ws = createWorkspace([skill])
  const request = recipe(edit)
  const { pinned, report } = await ws.preflight(request)
  assert.equal(report.ok, true)
  assert.equal(report.changes[0].before?.is_debuff, 0)
  assert.equal(report.changes[0].after?.is_debuff, 1)
  assert.deepEqual(report.changes[0].fields, ['is_debuff'])
  assert.equal(request.operations[0].expected, undefined)
  assert.equal(pinned.operations[0].expected?.before?.skill_level, 1)
  const restored = parseRecipe(serializeRecipe(pinned))
  assert.deepEqual(restored, pinned)
  assert.deepEqual(await ws.preview(restored), report)
  const { outputs } = await ws.build(restored, { requirePinned: true })
  assert.deepEqual(
    outputs.map((o) => o.path),
    [file],
  )
  const built = await createWorkspace(outputs).open(file)
  assert.equal(built.select(where)[0].is_debuff, 1)
  assert.equal(built.select({ skill_level: 2 })[0].is_debuff, 0)
  assert.equal((await ws.open(file)).select(where)[0].is_debuff, 0)
  const comparison = await createWorkspace([skill, { ...outputs[0], path: 'other/skillgrp.dat' }]).compare(
    file,
    'other/skillgrp.dat',
  )
  assert.equal(comparison.length, 1)
  assert.deepEqual(comparison[0].fields, ['is_debuff'])
  assert.deepEqual((await ws.build(restored)).outputs, outputs)
})

test('source changes outside the selected row are reported; changed rows never get rebound', async () => {
  const ws = createWorkspace([skill])
  const { pinned } = await ws.preflight(recipe(edit))
  const unrelated = await ws.build(recipe({ ...edit, where: { ...where, skill_level: 2 } }))
  const review = await createWorkspace(unrelated.outputs).preflight(pinned)
  assert.ok(review.report.ok)
  assert.equal(review.report.diagnostics[0].code, 'SOURCE_CHANGED')
  assert.deepEqual(review.pinned, pinned)
  const changed = await ws.build(recipe({ ...edit, values: { mp_consume: 123 } }))
  const updated = createWorkspace(changed.outputs)
  const review2 = await updated.preflight(pinned)
  assert.equal(review2.report.ok, false)
  assert.ok(review2.report.diagnostics.some((d) => d.code === 'TARGET_CHANGED'))
  assert.deepEqual(review2.pinned, pinned)
  assert.deepEqual((await updated.build(pinned)).outputs, [])
  const moved = recipe({
    ...edit,
    where: { ...where, skill_level: 2 },
    expected: pinned.operations[0].expected,
  })
  assert.equal((await ws.preview(moved)).ok, false)
})

test('a disabled operation is inert; enabling requires an explicit new preflight under requirePinned', async () => {
  const ws = createWorkspace([skill])
  const { pinned, report } = await ws.preflight(recipe({ ...edit, enabled: false, file: 'missing.dat' }))
  assert.equal(report.ok, true)
  assert.equal(report.diagnostics[0].code, 'DISABLED')
  assert.equal(pinned.operations[0].expected, undefined)
  assert.deepEqual((await ws.build(pinned)).outputs, [])
  const active = recipe({ ...edit, enabled: true })
  const blocked = await ws.build(active, { requirePinned: true })
  assert.equal(blocked.report.diagnostics[0].code, 'PIN_REQUIRED')
  assert.deepEqual(blocked.outputs, [])
  assert.equal(
    (await ws.build((await ws.preflight(active)).pinned, { requirePinned: true })).outputs.length,
    1,
  )
})

test('a pin cannot follow a new file, a changed operation kind or an in-place selector edit', async () => {
  const secondFile = 'other/skillgrp.dat'
  const ws = createWorkspace([skill, { ...skill, path: secondFile }])
  const { pinned } = await ws.preflight(recipe(edit))
  const op = pinned.operations[0]
  assert.ok(op.kind === 'update')
  const moved = recipe({ ...op, file: secondFile })
  const replaced = recipe({ id: op.id, file, kind: 'delete', where, expected: op.expected })
  for (const request of [moved, replaced]) {
    const result = await ws.build(request, { requirePinned: true })
    assert.deepEqual(result.outputs, [])
    assert.equal(result.report.diagnostics[0].code, 'TARGET_CHANGED')
  }
  op.where.is_debuff = 0
  assert.equal((await ws.preview(pinned)).ok, false)
})

test('no-ops produce no difference and a disabled conflicting operation cannot veto a file', async () => {
  const ws = createWorkspace([skill])
  const unchanged = recipe({ ...edit, values: { is_debuff: 0 } }, { ...edit, id: 'off', enabled: false })
  const result = await ws.build(unchanged)
  assert.ok(result.report.ok)
  assert.deepEqual(result.report.changes, [])
  assert.equal(result.outputs.length, 1)
  const other = 'other/skillgrp.dat'
  assert.deepEqual(
    await createWorkspace([skill, { ...result.outputs[0], path: other }]).compare(file, other),
    [],
  )
})

test('typed selectors respect ASCF metadata, FLOAT32 bit patterns and result limits', async () => {
  const ws = createWorkspace([skill])
  const doc = await ws.open(file)
  assert.deepEqual(
    doc.select({}, { offset: 1, limit: 1 }).map((row) => row.skill_level),
    [2],
  )
  assert.deepEqual(doc.select({}, { limit: 0 }), [])
  assert.throws(() => doc.select({}, { offset: -1 }), code('INVALID_RANGE'))
  const values = {
    hit_time: { bits: 2147483648 },
    enchant_icon: { mode: 'a' as const, text: 'icon', terminated: true },
  }
  const result = await ws.build(recipe({ ...edit, values }))
  assert.ok(result.report.ok)
  const reread = await createWorkspace(result.outputs).open(file)
  assert.equal(reread.select(values).length, 1)
  assert.deepEqual(reread.select({ enchant_icon: { ...values.enchant_icon, terminated: false } }), [])
  assert.deepEqual(reread.select({ ...where, hit_time: { bits: 0 } }), [])
})

test('conflicts, missing and ambiguous selectors, wrong types and key edits block the entire file', async () => {
  const ws = createWorkspace([skill])
  for (const [request, expected] of [
    [recipe(edit, { ...edit, id: 'second' }), 'CONFLICT'],
    [recipe({ ...edit, where: { skill_id: 1086 } }), 'AMBIGUOUS_TARGET'],
    [recipe({ ...edit, where: { skill_id: 42 } }), 'TARGET_NOT_FOUND'],
    [recipe({ ...edit, where: { index: 1 } }), 'UNKNOWN_FIELD'],
    [recipe({ ...edit, values: { icon: 2 } }), 'INVALID_VALUE'],
    [recipe({ ...edit, values: { skill_level: 2 } }), 'READ_ONLY_FIELD'],
    [recipe({ ...edit, values: { fake: 1 } }), 'UNKNOWN_FIELD'],
    [recipe({ id: 'delete', file, kind: 'delete', where }, edit), 'CONFLICT'],
  ] as const) {
    const { report, outputs } = await ws.build(request)
    assert.equal(report.ok, false)
    assert.deepEqual(outputs, [])
    const diagnostic = report.diagnostics.find((d) => d.code === expected)
    assert.ok(diagnostic, JSON.stringify(report))
    assert.equal(diagnostic.file, file)
    assert.ok(diagnostic.operation && diagnostic.message && diagnostic.stage)
    assert.equal(diagnostic.severity, 'error')
  }
})

test('atomic and independent builds isolate a failing file and buildEach preserves path, CRC and ASCF', async () => {
  const ws = createWorkspace([skill, label])
  const request = recipe({ ...edit, where: { skill_id: 1086 } }, changeText)
  assert.deepEqual((await ws.build(request)).outputs, [])
  const partial = await ws.build(request, { mode: 'independent' })
  assert.equal(partial.report.ok, false)
  assert.deepEqual(
    partial.outputs.map((o) => o.path),
    [text],
  )
  const doc = await createWorkspace(partial.outputs).open(text)
  assert.equal(doc.crcProfile, 'Lineage2Ver413')
  assert.deepEqual(doc.select(), [{ id: 1, text: 'New', mode: 'a', terminated: true }])
  const results = []
  for await (const result of ws.buildEach(request)) results.push(result)
  assert.deepEqual(
    results.map((r) => r.report.ok),
    [false, true],
  )
  assert.deepEqual(
    results.flatMap((r) => r.outputs),
    partial.outputs,
  )
})

test('build options and recipe are captured before asynchronous decoding and invalid modes fail closed', async () => {
  const ws = createWorkspace([skill, label])
  const options: { mode: 'atomic' | 'independent'; requirePinned: boolean } = {
    mode: 'atomic',
    requirePinned: true,
  }
  const request = recipe({ ...edit, where: { skill_id: 1086 } }, changeText)
  const pending = ws.build(request, options)
  options.mode = 'independent'
  options.requirePinned = false
  request.operations.length = 0
  const result = await pending
  assert.deepEqual(result.outputs, [])
  assert.deepEqual(
    result.report.diagnostics.map((d) => d.code),
    ['PIN_REQUIRED', 'PIN_REQUIRED'],
  )
  await assert.rejects(ws.build(recipe(edit), { mode: 'batch' as 'atomic' }), code('INVALID_OPTIONS'))
})

test('add requires a complete new record, delete uses the original identity; duplicates fail before export', async () => {
  const ws = createWorkspace([skill])
  const next = { ...(await ws.open(file)).select(where)[0], skill_level: 3 }
  const add: Operation = { id: 'plus', file, kind: 'add', values: next }
  const remove: Operation = { id: 'minus', file, kind: 'delete', where }
  const { pinned, report } = await ws.preflight(recipe(remove, add))
  assert.equal(report.ok, true)
  assert.equal(pinned.operations[1].expected?.before, null)
  const built = await ws.build(pinned, { requirePinned: true })
  const doc = await createWorkspace(built.outputs).open(file)
  assert.deepEqual(
    doc.select().map((row) => row.skill_level),
    [2, 3],
  )
  assert.equal((await ws.preview(recipe({ ...add, values: where }))).ok, false)
  assert.equal((await ws.preview(recipe({ ...add, values: { ...next, skill_level: 1 } }))).ok, false)
  assert.equal((await ws.preview(recipe(add, { ...add, id: 'again' }))).ok, false)
  assert.equal((await createWorkspace(built.outputs).preview(pinned)).ok, false)
})

test('SystemMsg writes only High Five fields and validates physical ranges', async () => {
  const name = 'systemmsg-e.dat'
  const doc = createScrydeDocument(name, 'systemmsg')
  assert.ok(!isTextDocument(doc) && !isStructuredDocument(doc))
  const bytes = await makeScrydeDocument(
    { kind: 'systemmsg', doc, rows: [{ ...blank(7), message: 'Test' }] },
    'dat',
    t,
  )
  const ws = createWorkspace([{ path: name, bytes }])
  const update: Operation = {
    id: 'msg',
    file: name,
    kind: 'update',
    where: { id: 7 },
    values: { message: 'Привет', colorR: 25 },
  }
  const out = await ws.build(recipe(update))
  assert.equal((await createWorkspace(out.outputs).open(name)).select()[0].message, 'Привет')
  const invalid: Cells[] = [{ unk2: 0 }, { colorR: 256 }, { head: 2 }, { messageMode: 'wrong' }]
  for (const values of invalid) assert.equal((await ws.preview(recipe({ ...update, values }))).ok, false)
})

test('rejects virtual row numbers, fixed cardinality changes and incompatible documents', async () => {
  const files: InputFile[] = []
  for (const path of ['EULA-e.dat', 'logongrp.dat'])
    files.push({ path, bytes: await readFile('public/originals/' + path) })
  const ws = createWorkspace(files)
  assert.throws(() => getSchema('unknown'), code('UNKNOWN_PROFILE'))
  assert.equal(getSchema('logongrp').fields.find((f) => f.key === 'ordinal')?.virtual, true)
  const doc = await ws.open('logongrp.dat')
  assert.throws(() => doc.select({ ordinal: 1 }), code('READ_ONLY_FIELD'))
  const eula = await ws.open('EULA-e.dat')
  const single = eula.select()[0]
  const bad = await ws.preview(
    recipe({ id: 'delete', kind: 'delete', file: eula.path, where: { eula: single.eula } }),
  )
  assert.equal(bad.diagnostics[0].code, 'FIXED_ROWS')
  await assert.rejects(ws.compare(doc.path, eula.path), code('INCOMPATIBLE_SCHEMA'))
})

test('rejects paths with aliases, non-Gamekit input, wrong profiles and malformed recipes', async () => {
  for (const path of [
    '../foo.dat',
    '/foo.dat',
    'C:/foo.dat',
    'a\\b.dat',
    'foo.dat.',
    'aux.dat',
    'a//b.dat',
  ])
    assert.throws(() => createWorkspace([{ ...skill, path }]), code('INVALID_PATH'))
  assert.throws(
    () => createWorkspace([skill, { ...skill, path: file.toUpperCase() }]),
    code('DUPLICATE_FILE'),
  )
  await assert.rejects(
    createWorkspace([{ ...skill, profile: 'skillname' }]).open(file),
    code('INCOMPATIBLE_SCHEMA'),
  )
  await assert.rejects(
    createWorkspace([{ path: file, bytes: Uint8Array.of(1, 2, 3) }]).open(file),
    code('UNSUPPORTED_CONTAINER'),
  )
  await assert.rejects(createWorkspace([]).open(file), code('FILE_NOT_FOUND'))
  for (const json of [
    '{',
    '{"version":2,"operations":[]}',
    JSON.stringify(recipe(edit, edit)),
    JSON.stringify(recipe({ ...edit, where: {} })),
    JSON.stringify({ ...recipe(edit), extra: true }),
  ])
    assert.throws(() => parseRecipe(json), code('INVALID_RECIPE'))
  assert.throws(
    () => serializeRecipe(recipe({ ...edit, values: { is_debuff: NaN } })),
    code('INVALID_RECIPE'),
  )
  const original = createWorkspace([{ ...label, path: 'other.dat', profile: 'classinfo' }])
  assert.equal((await original.open('other.dat')).profile, 'classinfo')
})
