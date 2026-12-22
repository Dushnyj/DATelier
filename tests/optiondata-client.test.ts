import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { decodeDatContainer } from '../src/datContainer.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import {
  createStructuredRow,
  readStructuredTable,
  structuredKey,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const profile = 'optiondata_client'
const empty = { text: '', mode: 'a', terminated: false } as const
const ascf = (text: string, mode: 'a' | 'u' = 'u') => ({ text, mode, terminated: true })

// Independent old Python decoder + original Scryde DDF l2disasm/l2asm roundtrip.
const fixtures = [
  ['e', 6579093, '920c507f8071e6abb1a70b4326a6f9032552aa25fd48644aa20b35d94b9cc451'],
  ['ru', 5635658, 'cd97bf8c3fbb26ac45daa73fa6b8958e1ec43994894eecacfac931a071d8b61d'],
] as const

test('OptionData_Client is a registered file family, not a bare optiondata filename', () => {
  const descriptor = getStructuredProfile(profile)
  assert.equal(descriptor.crcProfile, 'GamekitData413')
  assert.deepEqual(descriptor.keyFields, ['id'])
  assert.deepEqual(
    descriptor.fields.map(({ key, kind }) => [key, kind]),
    [
      ['id', 'uint'],
      ['level', 'uint'],
      ['var_of_level', 'uint'],
      ['effect1_desc', 'ascf'],
      ['effect2_desc', 'ascf'],
      ['effect3_desc', 'ascf'],
    ],
  )
  for (const language of ['e', 'ru']) {
    const name = `${profile}-${language}.dat`
    assert.ok(originalNames.includes(name))
    assert.equal(profileForFilename(name.toUpperCase()), profile)
    assert.equal(profileForFilename(name.replace('.dat', '-edited.dat')), profile)
  }
  assert.equal(profileForFilename('optiondata-e.dat'), undefined)
})

for (const [language, payloadLength, payloadHash] of fixtures) {
  fixtureTest(
    `OptionData_Client ${language.toUpperCase()}: 61,198 unique IDs, all six fields and exact original bytes`,
    async () => {
      const filename = `${profile}-${language}.dat`
      const original = await readLegacyGamekitFixture(`fixtures/local/scryde-high-five/${filename}`)
      const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
      assert.equal(crcProfile, 'GamekitData413')
      assert.equal(payload.length, payloadLength)
      assert.equal(createHash('sha256').update(payload).digest('hex'), payloadHash)
      const doc = await parseDocument(filename.toUpperCase(), original, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.crcProfile, crcProfile)
      assert.equal(doc.rows.length, 61198)
      assert.equal(new Set(doc.rows.map((r) => r.id)).size, doc.rows.length)
      assert.deepEqual(doc.rows[0], {
        id: '1',
        values: {
          id: 1,
          level: 1,
          var_of_level: 1,
          effect1_desc:
            language === 'e' ? ascf('P. Def. increases by 15.45.', 'a') : ascf('Физ. Защ. +15,45'),
          effect2_desc: empty,
          effect3_desc: empty,
        },
      })
      assert.deepEqual(doc.rows.at(-1), {
        id: '61201',
        values: {
          id: 61201,
          level: 2000,
          var_of_level: 2,
          effect1_desc: ascf(
            language === 'e' ? 'M. Critical Chance increases by 1.5%.' : 'Шанс Крит. Атк. магией +1,5%',
          ),
          effect2_desc: empty,
          effect3_desc: empty,
        },
      })
      const third = doc.rows.find((row) => row.id === (language === 'e' ? '24973' : '24970'))!
      assert.ok(third)
      assert.deepEqual(
        third.values.effect3_desc,
        language === 'e'
          ? ascf('Increases Critical Damage by 41.3 and Magical Crit\\nical Rate by 2.', 'a')
          : ascf('Скорость +7'),
      )
      assert.deepEqual(writeStructuredTable(doc.rows, profile, t), payload)
      assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), original)

      // Both project exports can contain the real full document; import depends on
      // the embedded profile even when the user has renamed the .JSON/.TSV file.
      for (const format of ['json', 'txt'] as const) {
        const saved = await makeDocument({ kind: 'structured', doc, rows: doc.rows }, format, t)
        const reopened = await parseDocument(`backup.${format}`, saved, t)
        assert.ok(isStructuredDocument(reopened))
        assert.equal(reopened.profile, profile)
        assert.equal(reopened.crcProfile, crcProfile)
        assert.deepEqual(reopened.rows, doc.rows)
      }
    },
  )
}

test('OptionData_Client edits preserve independent numeric fields and all three ASCF values on DAT export', async () => {
  const doc = createDocument(`${profile}-ru.dat`, profile)
  assert.ok(isStructuredDocument(doc))
  const first = createStructuredRow(profile, [12])
  const second = createStructuredRow(profile, [13])
  first.values.level = 2000
  first.values.var_of_level = 2
  first.values.effect1_desc = ascf('Физ. Защ. +15,45')
  first.values.effect2_desc = { text: 'a\0b', mode: 'a', terminated: true }
  first.values.effect3_desc = empty
  const other = { ...first, values: { ...first.values, effect3_desc: ascf('Дополнительный эффект 🌙') } }
  const rows = [first, second]
  const differences = diffStructured(rows, [other, second], structuredGroups(profile), profile)
  assert.equal(differences.length, 1)
  assert.equal(differences[0].id, first.id)
  const merged = mergeStructured(rows, differences, profile)
  assert.deepEqual(merged, [other, second])
  assert.equal(structuredKey(profile, other.values), '12')
  assert.throws(() => validateStructuredRows([first, other], profile, t), /duplicate/i)

  const encoded = await makeDocument({ kind: 'structured', doc, rows: merged }, 'dat', t)
  const decoded = await decodeDatContainer(encoded)
  assert.equal(decoded.container, 'Lineage2Ver413')
  assert.equal(decoded.crcProfile, undefined)
  assert.deepEqual(readStructuredTable(decoded.payload, profile, t), merged)
  const renamed = await parseDocument('backup.dat', encoded, t, profile)
  assert.ok(isStructuredDocument(renamed))
  assert.equal(renamed.profile, profile)
  assert.deepEqual(renamed.rows, merged)
})
