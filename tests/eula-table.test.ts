import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { decodeLineage413 } from '../src/lineage413.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  readStructuredTable,
  structuredKey,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'
import { patchStructuredRecord } from '../src/structuredEditing.ts'
import { diffStructured, mergeStructured, structuredGroups } from '../src/structuredComparison.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const profile = 'eula' as StructuredProfileId
const ascii = (text: string) => ({ text, mode: 'a' as const, terminated: true })
const wide = (text: string) => ({ text, mode: 'u' as const, terminated: true })
const safePackage = Buffer.from('0c536166655061636b61676500', 'hex')

// Independently checked: old Python 413 decoder, then l2disasm/l2asm with
// the existing Scryde eula-e.ddf (uncounted, one record, four ASCFs).
const fixtures = [
  [
    'EULA-e.dat',
    2370,
    1166,
    '\r\nBy agreeing',
    'cf120d000a00',
    'd6f4d6649cb99f6bd4e16c70d70befe2eabebbe86916549beb8345d23aa3e2bd',
  ],
  [
    'eula-ru.dat',
    2350,
    1156,
    '\r\nСоглашаясь',
    'c5120d000a00',
    '242679586c2c83cdc3878011a6ea364f058dd098958014b60e35431be501b8a7',
  ],
] as const

for (const [name, size, textLength, start, prefix, hash] of fixtures) {
  fixtureTest(
    name + ': uncounted single record preserves the exact original payload and all document formats',
    async () => {
      const original = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
      const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
      assert.equal(crcProfile, 'GamekitData413')
      assert.equal(payload.length, size)
      assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
      // The leading bytes are the wide ASCF packed length and CRLF, not a row count.
      assert.equal(Buffer.from(payload.subarray(0, 6)).toString('hex'), prefix)
      // fin3 really is a SafePackage ASCF, independently followed by the normal trailer.
      assert.deepEqual(Buffer.from(payload.subarray(-26)), Buffer.concat([safePackage, safePackage]))
      const descriptor = getStructuredProfile(profile)
      assert.equal(descriptor.crcProfile, 'GamekitData413')
      assert.deepEqual(descriptor.keyFields, [])
      assert.deepEqual(
        descriptor.fields.map((field) => field.key),
        ['eula', 'fin1', 'fin2', 'fin3'],
      )
      const rows = readStructuredTable(payload, profile, t)
      assert.equal(rows.length, 1)
      assert.equal(rows[0].id, '1')
      const value = rows[0].values.eula
      assert.ok(typeof value === 'object' && value && !Array.isArray(value) && 'text' in value)
      assert.equal(value.text.length, textLength)
      assert.ok(value.text.startsWith(start))
      assert.ok(value.text.endsWith('\r\n\r\n'))
      assert.deepEqual(value, wide(value.text))
      assert.deepEqual(rows[0].values.fin1, ascii('\r\n'))
      assert.deepEqual(rows[0].values.fin2, ascii('\r\n'))
      assert.deepEqual(rows[0].values.fin3, ascii('SafePackage'))
      assert.deepEqual(writeStructuredTable(rows, profile, t), payload)

      const doc = await parseDocument(name, original, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.deepEqual(doc.rows, rows)
      assert.deepEqual(await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t), original)
      const updated = patchStructuredRecord(
        profile,
        rows[0],
        { eula: wide(value.text + '\r\nПроверка DATelier\t🌙\r\n') },
        new Map([['1', rows[0]]]),
        t,
      )
      assert.equal(updated.id, '1')
      assert.equal(structuredKey(profile, updated.values), '1')
      const changed = [updated]
      const plain = writeStructuredTable(changed, profile, t)
      assert.notDeepEqual(plain, payload)
      assert.deepEqual(Buffer.from(plain.subarray(-26)), Buffer.concat([safePackage, safePackage]))
      for (const format of ['dat', 'json', 'txt'] as const) {
        const output = await makeDocument({ kind: 'structured', doc, rows: changed }, format, t)
        if (format === 'dat') {
          const decoded = await decodeGamekit413WithProfile(output)
          assert.equal(decoded.crcProfile, 'GamekitData413')
          assert.deepEqual(decoded.payload, plain)
        }
        const imported = await parseDocument(format === 'dat' ? name : 'renamed.' + format, output, t)
        assert.ok(isStructuredDocument(imported))
        assert.equal(imported.profile, profile)
        assert.equal(imported.crcProfile, 'GamekitData413')
        assert.deepEqual(imported.rows, changed)
      }
      const differences = diffStructured(rows, changed, structuredGroups(profile), profile)
      assert.equal(differences.length, 1)
      assert.deepEqual(mergeStructured(rows, differences, profile), changed)
    },
  )
}

test('new EULA creates exactly one editable record with no on-disk ID or count', async () => {
  const doc = createDocument('eula-ru.dat', profile)
  assert.ok(isStructuredDocument(doc))
  assert.equal(doc.rows.length, 1)
  const row = doc.rows[0]
  assert.equal(row.id, '1')
  assert.deepEqual(row, createStructuredRow(profile, []))
  assert.deepEqual(row.values.fin1, ascii('\r\n'))
  assert.deepEqual(row.values.fin2, ascii('\r\n'))
  assert.deepEqual(row.values.fin3, ascii('SafePackage'))
  const edited = [{ ...row, values: { ...row.values, eula: wide('A') } }]
  const plain = writeStructuredTable(edited, profile, t)
  // 0x82 = wide packed length 2, followed by UTF-16LE A and NUL;
  // no fake ID or uint32 count preceding it.
  assert.deepEqual(
    Buffer.from(plain),
    Buffer.concat([Buffer.from('8241000000030d0a00030d0a00', 'hex'), safePackage, safePackage]),
  )
  assert.deepEqual(readStructuredTable(plain, profile, t), edited)
  for (const invalid of [[], [row, row], [{ ...row, id: '2' }]]) {
    assert.throws(() => validateStructuredRows(invalid, profile, t))
    assert.throws(() => writeStructuredTable(invalid, profile, t))
  }
  for (const invalid of [
    plain.subarray(0, -13),
    Buffer.concat([plain, safePackage]),
    Buffer.concat([Buffer.from([1, 0, 0, 0]), plain]),
  ]) {
    assert.throws(() => readStructuredTable(invalid, profile, t))
  }
  const encrypted = await makeDocument({ kind: 'structured', doc, rows: edited }, 'dat', t)
  assert.deepEqual(await decodeLineage413(encrypted), plain)
})
