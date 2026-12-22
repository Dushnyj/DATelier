import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  createDocument,
  isStructuredDocument,
  compatible,
  makeDocument,
  parseDocument,
} from '../src/documents.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  type StructuredRow,
  sameStructured,
  validateStructuredRows,
  structuredKey,
  floatToBits,
  floatFromBits,
  formatFloat32,
} from '../src/structuredTable.ts'
import { patchStructuredRecord } from '../src/structuredEditing.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'
import { session, workspaceReducer, snapshot, unsaved } from '../src/Workspace.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const fixtures = [
  ['huntingzone', 290, 'GamekitData413'],
  ['raiddata', 274, 'GamekitData413'],
  ['actionname', 203, 'Lineage2Ver413'],
  ['commandname', 174, 'Lineage2Ver413'],
] as const

test('registry exposes exactly 78 supported originals and the standard default container', () => {
  assert.equal(originalNames.length, 78)
  assert.equal(new Set(originalNames).size, 78)
  for (const [profile] of fixtures)
    for (const lang of ['e', 'ru']) {
      const name = profile + '-' + lang + '.dat'
      assert.equal(profileForFilename(name.toUpperCase()), profile)
      assert.ok(originalNames.includes(name))
      const doc = createDocument(name, profile as StructuredProfileId)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.container, 'Lineage2Ver413')
      assert.equal(doc.crcProfile, undefined)
    }
})

for (const [profile, count, crc] of fixtures)
  for (const lang of ['e', 'ru']) {
    const name = profile + '-' + lang + '.dat'
    fixtureTest(
      name + ': common document routes preserve actual typed fields, keys, encrypted DAT, JSON and TSV',
      { skip: !existsSync('fixtures/local/scryde-high-five/' + name) },
      async () => {
        const bytes = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
        const doc = await parseDocument(name, bytes, t)
        assert.ok(isStructuredDocument(doc))
        assert.equal(doc.profile, profile)
        assert.equal(doc.rows.length, count)
        assert.equal(doc.crcProfile, crc)
        assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), bytes)
        const schema = getStructuredProfile(doc.profile),
          first = doc.rows[0]
        const value = first.values[schema.summaryField]
        const patch =
          typeof value === 'string'
            ? 'Проверка DATelier'
            : {
                text: profile === 'commandname' ? 'datelier_alias_test' : 'Проверка DATelier',
                mode: 'u' as const,
                terminated: true,
              }
        const updated = patchStructuredRecord(
          doc.profile,
          first,
          { [schema.summaryField]: patch },
          new Map(doc.rows.map((r) => [r.id, r])),
          t,
        )
        const rows = [updated, ...doc.rows.slice(1)]
        for (const format of ['dat', 'json', 'txt'] as const) {
          const exported = await makeDocument({ kind: 'structured', doc, rows }, format, t)
          if (format === 'dat') assert.equal((await decodeGamekit413WithProfile(exported)).crcProfile, crc)
          const imported = await parseDocument(
            format === 'dat' ? name.replace('.dat', '-edited.dat') : 'renamed.' + format,
            exported,
            t,
          )
          assert.ok(isStructuredDocument(imported))
          assert.equal(imported.profile, profile)
          assert.equal(imported.crcProfile, crc)
          assert.deepEqual(imported.rows, rows)
        }
        if (profile === 'commandname') {
          assert.equal(new Set(doc.rows.map((r) => r.values.id)).size, 152)
          assert.equal(new Set(doc.rows.map((r) => r.id)).size, 174)
          assert.equal(updated.id, '@datelier_alias_test')
        } else assert.equal(updated.id, first.id)
      },
    )
  }

test('Float32 bit payloads survive all document formats, including -0 and a noncanonical NaN payload', async () => {
  const doc = createDocument('huntingzone-ru.dat', 'huntingzone' as StructuredProfileId)
  assert.ok(isStructuredDocument(doc))
  const initial = createStructuredRow(doc.profile, [17])
  const row: StructuredRow = {
    ...initial,
    values: {
      ...initial.values,
      loc_x: { bits: 0x80000000 },
      loc_y: { bits: 0x7fc01234 },
      loc_z: { bits: floatToBits(-123.625) },
    },
  }
  assert.ok(Object.is(floatFromBits(0x80000000), -0))
  assert.ok(Number.isNaN(floatFromBits(0x7fc01234)))
  assert.equal(formatFloat32({ bits: floatToBits(-123.625) }), '-123.625')
  for (const format of ['dat', 'json', 'txt'] as const) {
    const bytes = await makeDocument({ kind: 'structured', doc, rows: [row] }, format, t)
    const reopened = await parseDocument('huntingzone-ru-edited.' + format, bytes, t)
    assert.ok(isStructuredDocument(reopened))
    assert.deepEqual(reopened.rows, [row])
  }
  const changed = { ...row, values: { ...row.values, loc_x: { bits: 0 } } }
  assert.ok(!sameStructured(row, changed))
  const ds = diffStructured([row], [changed], structuredGroups(doc.profile), doc.profile)
  assert.equal(ds.length, 1)
  assert.deepEqual(mergeStructured([row], ds, doc.profile), [changed])
})

test('command aliases with identical numeric IDs survive rename, numeric edits, history, and comparison independently', () => {
  const doc = createDocument('commandname-e.dat', 'commandname' as StructuredProfileId)
  assert.ok(isStructuredDocument(doc))
  const a = createStructuredRow(doc.profile, ['a'])
  const b = createStructuredRow(doc.profile, ['attack'])
  a.values.id = b.values.id = 8
  a.values.nbr = b.values.nbr = 9
  const rows = [a, b],
    index = new Map(rows.map((r) => [r.id, r]))
  validateStructuredRows(rows, doc.profile, t)
  assert.throws(() =>
    patchStructuredRecord(
      doc.profile,
      a,
      { name: { text: 'attack', mode: 'a', terminated: true } },
      index,
      t,
    ),
  )
  const renamed = patchStructuredRecord(
    doc.profile,
    a,
    { name: { text: 'a_test', mode: 'a', terminated: true } },
    index,
    t,
  )
  assert.equal(renamed.id, '@a_test')
  assert.equal(renamed.values.id, 8)
  assert.equal(renamed.values.nbr, 9)
  assert.equal(a.id, '@a')
  assert.equal(
    structuredKey(doc.profile, { ...a.values, name: { text: 'a', mode: 'u', terminated: false } }),
    '@a',
  )
  const numeric = patchStructuredRecord(doc.profile, b, { id: 20, nbr: 30 }, index, t)
  assert.equal(numeric.id, b.id)
  const delta = diffStructured(rows, [a, numeric], structuredGroups(doc.profile), doc.profile)
  assert.equal(delta.length, 1)
  assert.equal(delta[0].id, b.id)
  assert.deepEqual(mergeStructured(rows, delta, doc.profile), [a, numeric])
  const renames = diffStructured(rows, [renamed, b], structuredGroups(doc.profile), doc.profile)
  assert.equal(renames.length, 2)
  assert.ok(renames.some((d) => d.id === a.id && !d.other))
  assert.ok(renames.some((d) => d.id === renamed.id && !d.base))
  assert.equal(
    compatible(doc, createDocument('commandname-ru.dat', 'commandname' as StructuredProfileId)),
    true,
  )
  assert.equal(
    compatible(doc, createDocument('actionname-ru.dat', 'actionname' as StructuredProfileId)),
    false,
  )
  const left = session('left', { ...doc, rows })
  let state = { active: 'left', sessions: [left] } as Parameters<typeof workspaceReducer>[0]
  state = workspaceReducer(state, {
    kind: 'structured-edit',
    key: 'left',
    action: { type: 'edit', id: renamed.id, rows: [renamed, b] },
  })
  assert.equal(state.sessions[0].history.id, renamed.id)
  assert.ok(unsaved(state.sessions[0].history))
  const source = snapshot(state.sessions[0])
  state = workspaceReducer(state, { kind: 'history', key: 'left', action: { type: 'undo' } })
  assert.equal(state.sessions[0].history.id, a.id)
  assert.deepEqual(state.sessions[0].history.rows, rows)
  state = workspaceReducer(state, { kind: 'history', key: 'left', action: { type: 'redo' } })
  assert.equal(state.sessions[0].history.id, renamed.id)
  assert.deepEqual(source.rows, [renamed, b])
})

test('fixed numeric keys remain immutable when editing ordinary values', () => {
  const row = createStructuredRow('skillname', [123, 1])
  assert.throws(() => patchStructuredRecord('skillname', row, { id: 124 }, new Map([[row.id, row]]), t))
  assert.throws(() => patchStructuredRecord('skillname', row, { level: 2 }, new Map([[row.id, row]]), t))
  assert.equal(row.id, '123:1')
})
