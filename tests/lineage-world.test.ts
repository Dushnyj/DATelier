import { hasLocalDatFixtures } from './localFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { decodeLineage413 } from '../src/lineage413.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import {
  createStructuredRow,
  floatToBits,
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const sha = (payload: Uint8Array) => createHash('sha256').update(payload).digest('hex')
const wide = (text: string) => ({ text, mode: 'u' as const, terminated: true })
const ascii = (text: string) => ({ text, mode: 'a' as const, terminated: true })
const header = (data: Uint8Array) => new TextDecoder('utf-16le').decode(data.subarray(0, 28))

// Independently decoded and rebuilt with the original Scryde DDFs, not the
// application's reader/writer. The two zone originals have identical contents.
const fixtures = [
  [
    'additionaleffect',
    'additionaleffect.dat',
    246,
    11375,
    '03488055eb3c32349187459856e43eeffac5fe6ed67f2ff98dbea7eb4b5438dc',
  ],
  [
    'zonename',
    'ZoneName-e.dat',
    528,
    43270,
    '1813056a5d46781ee85c7820cf5cd9b128dc93e12c347d15e1938cabbd9e298a',
  ],
  [
    'zonename',
    'zonename-ru.dat',
    528,
    43270,
    '1813056a5d46781ee85c7820cf5cd9b128dc93e12c347d15e1938cabbd9e298a',
  ],
  [
    'questname',
    'questname-e.dat',
    3830,
    1839358,
    '955bbc2815f6bdd08cc7720e7c42c8a496e66196b772c55855897c52a8a53120',
  ],
  [
    'questname',
    'questname-ru.dat',
    3830,
    2813570,
    '72a21c8eae0ca53f537968e9c3e21759c76a9e6117e833b220580f24ac6d73d3',
  ],
] as const

for (const [profile, filename, count, size, hash] of fixtures) {
  fixtureTest(
    filename + ': exact original payload, typed rows and standard encrypted exports',
    async () => {
      const raw = await readFile('fixtures/local/scryde-high-five/' + filename)
      assert.equal(header(raw), 'Lineage2Ver413')
      assert.equal(profileForFilename(filename.toUpperCase()), profile)
      assert.ok(originalNames.includes(filename.toLowerCase()))
      const doc = await parseDocument(filename, raw, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.name, filename)
      assert.equal(doc.container, 'Lineage2Ver413')
      assert.equal(doc.crcProfile, undefined)
      assert.equal(doc.rows.length, count)
      assert.equal(new Set(doc.rows.map((row) => row.id)).size, count)

      const payload = writeStructuredTable(doc.rows, profile, t)
      assert.equal(payload.length, size)
      assert.equal(sha(payload), hash)
      assert.deepEqual(await decodeLineage413(raw), payload)
      assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), raw)

      const first = doc.rows[0]
      let patch: StructuredRow['values']
      if (profile === 'additionaleffect') {
        assert.equal(first.id, '15547')
        assert.deepEqual(first.values.name, ascii('GamekitEffect.weapon_perezhammer'))
        patch = { name: ascii('GamekitEffect.test_effect') }
      } else if (profile === 'zonename') {
        assert.equal(first.id, '0')
        assert.deepEqual(first.values.zone_name, ascii('Neutral Waterways'))
        assert.deepEqual(first.values.coords, [-1, -1, -1, -1, -1, -1])
        assert.deepEqual(first.values.top_z, { bits: floatToBits(30000) })
        assert.deepEqual(first.values.bottom_z, { bits: floatToBits(-30000) })
        patch = {
          zone_name: wide('Проверка зоны'),
          top_z: { bits: floatToBits(1024.5) },
          bottom_z: { bits: 0x80000000 },
          coords: [-2147483648, -1, 0, 32767, 123456, 2147483647],
          map: ascii('Test.Map'),
        }
        assert.throws(() =>
          validateStructuredRows([{ ...first, values: { ...first.values, coords: [1, 2] } }], profile, t),
        )
      } else {
        assert.equal(first.id, '1:1')
        assert.equal(first.values.tag, 1)
        assert.equal(first.values.lvl_min, 2)
        assert.equal(first.values.lvl_max, 5)
        assert.equal(first.values.quest_type, 3)
        assert.equal(first.values.quest_prog, 1)
        const expectedName = filename.endsWith('-ru.dat') ? 'Любовное послание' : 'Letters of Love'
        assert.equal((first.values.main_name as { text: string }).text, expectedName)
        assert.equal(new Set(doc.rows.map((row) => row.values.quest_id)).size, 637)
        assert.ok(doc.rows.some((row) => row.values.quest_prog === 0xffffffff))
        assert.equal(
          doc.rows.filter(
            (row) => (row.values.items as number[]).length !== (row.values.num_items as number[]).length,
          ).length,
          2,
        )
        patch = {
          main_name: wide('Тестовый квест'),
          prog_name: ascii('New stage'),
          short_description: wide('Описание задачи\r\nВторая строка'),
          items: [1864, 57, -1],
          num_items: [3, 4], // counted independently
          req_class: [1, 2, 3],
          req_item: [1024],
          quest_x: { bits: floatToBits(-1234.5) },
          contact_npc_x: { bits: 0x80000000 },
        }
      }

      // Export edited complete files, retaining the initial container and every
      // untouched record. Project exchange also preserves container metadata.
      const edited = [{ ...first, values: { ...first.values, ...patch } }, ...doc.rows.slice(1)]
      const expected = writeStructuredTable(edited, profile, t)
      assert.notEqual(sha(expected), hash)
      assert.deepEqual(readStructuredTable(expected, profile, t), edited)
      const saved = await makeDocument({ kind: 'structured', doc, rows: edited }, 'dat', t)
      assert.equal(header(saved), 'Lineage2Ver413')
      assert.deepEqual(await decodeLineage413(saved), expected)
      const reopened = await parseDocument(filename, saved, t)
      assert.ok(isStructuredDocument(reopened))
      assert.equal(reopened.container, 'Lineage2Ver413')
      assert.equal(reopened.crcProfile, undefined)
      assert.deepEqual(reopened.rows, edited)
      assert.equal(sha(writeStructuredTable(reopened.rows, profile, t)), sha(expected))

      const differences = diffStructured(doc.rows, edited, structuredGroups(profile), profile)
      assert.equal(differences.length, 1)
      assert.equal(differences[0].id, first.id)
      assert.deepEqual(mergeStructured(doc.rows, differences, profile), edited)
      for (const format of ['json', 'txt'] as const) {
        const encoded = await makeDocument({ kind: 'structured', doc, rows: edited }, format, t)
        const project = await parseDocument('backup.' + format, encoded, t)
        assert.ok(isStructuredDocument(project))
        assert.equal(project.profile, profile)
        assert.equal(project.container, 'Lineage2Ver413')
        assert.equal(project.crcProfile, undefined)
        assert.deepEqual(project.rows, edited)
      }
    },
  )
}

test('new world documents use a standard container, including a UINT quest-stage sentinel', async () => {
  const keys = [
    ['additionaleffect', 'additionaleffect.dat', [123]],
    ['zonename', 'ZoneName-e.dat', [0]],
    ['questname', 'questname-ru.dat', [1, 0xffffffff]],
  ] as const
  for (const [profile, name, key] of keys) {
    const doc = createDocument(name, profile)
    assert.ok(isStructuredDocument(doc))
    assert.equal(doc.container, 'Lineage2Ver413')
    assert.equal(doc.crcProfile, undefined)
    const row = createStructuredRow(profile, key)
    assert.equal(row.id, key.join(':'))
    if (profile === 'questname') assert.equal(row.values.tag, 1)
    const encoded = await makeDocument({ kind: 'structured', doc, rows: [row] }, 'dat', t)
    assert.equal(header(encoded), 'Lineage2Ver413')
    const imported = await parseDocument(name, encoded, t)
    assert.ok(isStructuredDocument(imported))
    assert.deepEqual(imported.rows, [row])
  }
})
