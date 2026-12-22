import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  compatible,
  createDocument,
  isStructuredDocument,
  makeDocument,
  parseDocument,
} from '../src/documents.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'
import { createStructuredRow, type StructuredRow, sameStructured } from '../src/structuredTable.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const fixtures = [
  ['castlename', 83, 'Lineage2Ver413'],
  ['servername', 131, 'GamekitData413'],
  ['staticobject', 1363, 'Lineage2Ver413'],
  ['productname', 1074, 'Lineage2Ver413'],
  ['hennagrp', 216, 'GamekitData413'],
  ['symbolname', 13, 'Lineage2Ver413'],
] as const

test('registry includes all six additional EN/RU schema pairs in the supported catalog', () => {
  assert.equal(originalNames.length, 78)
  assert.equal(new Set(originalNames).size, 78)
  for (const [profile] of fixtures) {
    for (const lang of ['e', 'ru']) {
      const name = profile + '-' + lang + '.dat'
      assert.equal(profileForFilename(name.toUpperCase()), profile)
      assert.equal(profileForFilename(name.replace('.dat', '-edited.dat')), profile)
      assert.ok(originalNames.includes(name))
      const doc = createDocument(name, profile as StructuredProfileId)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.container, 'Lineage2Ver413')
      assert.equal(doc.crcProfile, undefined)
    }
  }
})

for (const [profile, count, crc] of fixtures) {
  for (const lang of ['e', 'ru']) {
    const name = profile + '-' + lang + '.dat'
    fixtureTest(
      name + ': common document routes and export preserve every row plus original CRC metadata',
      { skip: !existsSync('fixtures/local/scryde-high-five/' + name) },
      async () => {
        const original = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
        const doc = await parseDocument(name, original, t)
        assert.ok(isStructuredDocument(doc))
        assert.equal(doc.profile, profile)
        assert.equal(doc.crcProfile, crc)
        assert.equal(doc.rows.length, count)
        assert.deepEqual(
          await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t),
          original,
        )
        const schema = getStructuredProfile(doc.profile)
        const value = doc.rows[0].values[schema.summaryField]
        const text = 'DATelier — новая строка \t\n'
        const edited: StructuredRow = {
          ...doc.rows[0],
          values: {
            ...doc.rows[0].values,
            [schema.summaryField]: typeof value === 'string' ? text : { text, mode: 'u', terminated: true },
          },
        }
        const rows = [edited, ...doc.rows.slice(1)]
        const dat = await makeDocument({ kind: 'structured', doc, rows }, 'dat', t)
        const decoded = await decodeGamekit413WithProfile(dat)
        assert.equal(decoded.crcProfile, crc)
        const reopened = await parseDocument(name.replace('.dat', '-edited.dat'), dat, t)
        assert.ok(isStructuredDocument(reopened))
        assert.deepEqual(reopened.rows, rows)
        const differences = diffStructured(
          doc.rows,
          reopened.rows,
          structuredGroups(doc.profile),
          doc.profile,
        )
        assert.equal(differences.length, 1)
        assert.equal(differences[0].id, edited.id)
        assert.deepEqual(mergeStructured(doc.rows, differences, doc.profile), rows)
        for (const format of ['json', 'txt'] as const) {
          const exported = await makeDocument({ kind: 'structured', doc, rows }, format, t)
          const imported = await parseDocument('renamed.' + format, exported, t)
          assert.ok(isStructuredDocument(imported))
          assert.equal(imported.profile, doc.profile)
          assert.equal(imported.crcProfile, crc)
          assert.equal(imported.rows.length, count)
          assert.ok(imported.rows.every((row, i) => sameStructured(row, rows[i])))
        }
      },
    )
  }
}
test('new and duplicated CastleName rows suggest independent fresh nbr values and preserve old ordinals', () => {
  const profile = 'castlename' as StructuredProfileId
  const base = createStructuredRow(profile, [1])
  const existing = [{ ...base, values: { ...base.values, nbr: 9 } }]
  const added = createStructuredRow(profile, [2], undefined, existing)
  assert.equal(added.values.nbr, 10)
  assert.equal(added.values.tag, 1)
  const copy = createStructuredRow(profile, [3], existing[0], [...existing, added])
  assert.equal(copy.values.nbr, 11)
  assert.equal(copy.values.tag, 1)
  assert.equal(existing[0].values.nbr, 9)
  assert.equal(existing[0].id, '1')
  const fullRange = [
    { ...existing[0], values: { ...existing[0].values, nbr: 0 } },
    { ...added, values: { ...added.values, nbr: 4294967295 } },
  ]
  const wrapped = createStructuredRow(profile, [4], undefined, fullRange)
  assert.equal(wrapped.values.nbr, 1)
  assert.equal(fullRange[1].values.nbr, 4294967295)
})
test('new profiles compare only same family; identical byte schema does not imply semantic compatibility', () => {
  const base = createDocument('staticobject-e.dat', 'staticobject' as StructuredProfileId)
  assert.equal(
    compatible(base, createDocument('staticobject-ru.dat', 'staticobject' as StructuredProfileId)),
    true,
  )
  assert.equal(
    compatible(base, createDocument('productname-ru.dat', 'productname' as StructuredProfileId)),
    false,
  )
})
