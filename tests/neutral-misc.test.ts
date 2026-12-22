import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { createDocument, isStructuredDocument, makeDocument, parseDocument } from '../src/documents.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import {
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'
import type { StructuredRow } from '../src/structuredTable.ts'
import type { StructuredProfileId, StructuredValue } from '../src/structuredProfiles.ts'
import { neutralMiscProfiles } from '../src/neutralMiscProfiles.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en

// Independently verified by the legacy Python decoder + a separate stdlib
// struct/ASCF/UNICODE parser and writer. The six available original Scryde
// DDFs also round-trip without a single byte difference using l2disasm/l2asm.
const fixtures = [
  ['exceptionminimapdata', 16, 873, '55ab3dc34eb8548ce45933dfa28fe1d590eaf46814e1748e9ac9a49570039dfb'],
  ['goodsicon', 5, 357, '5919a89be872aedd3ec65a6e0ae8a601c47970b00fd5a1ea459dd910a3d21ef2'],
  ['logongrp', 8, 141, '23edff80f343dde0cacdfcad7f69db1b17374a562e2954d850c40577baae4ffc'],
  ['mantleexception', 92, 13033, 'd17c6eb7413e6b8b79222ec7d8ded1fd387ce0cb7bff206780ee157913ac0368'],
  ['posteffectdata', 8, 675, '11632358f3b889035343ba0f4737de6e773ee9531284cd87993fdbe5b1e5a920'],
  ['charcreategrp', 20, 813, '6e2880fc9caf3c1aacf4e5bafd74767f2e86863be88f22c08e3d17649a7fcb7d'],
  ['sceneplayerdata', 26, 1339, 'bc2c04b97949673938763d0e87bd2d48668b9c23bf3bdb7c6a830f90e3f5b85e'],
  ['ridedata', 70, 35373, '487860744adb08fed18f3ab925a5d34924b4caa2166eb961f5badc9ebd656e47'],
  ['transformdata', 368, 56329, 'a0c9d5b01711ba3564442156629e206e6320f098905091b0df9d950147b5dd65'],
  ['hairaccessorylocgrp', 144, 64537, '59927711239313d5ee40d58eb779b8c642d7a78735406478710e1f25cf02eef4'],
] as const

type MiscId = keyof typeof neutralMiscProfiles
const ascf = (text: string) => ({ text, mode: 'u' as const, terminated: true })
function replaceFirst(values: StructuredValue, value: StructuredValue): StructuredValue[] {
  assert.ok(Array.isArray(values))
  return [value, ...values.slice(1)]
}

function editedRow(profile: MiscId, row: StructuredRow) {
  const v = row.values
  const edits: Record<MiscId, () => Record<string, StructuredValue>> = {
    exceptionminimapdata: () => ({ name: ascf('Проверка миникарты'), int_8: -77 }),
    goodsicon: () => ({ icon: 'icon.test' }),
    logongrp: () => ({ x: { bits: 0x80000000 } }),
    mantleexception: () => {
      assert.ok(Array.isArray(v.entries))
      return { entries: [...v.entries, [17, ascf('Тестовый ресурс')]] }
    },
    posteffectdata: () => ({ float_5: { bits: 0x41440000 }, word_11: 4 }),
    charcreategrp: () => ({ flts: replaceFirst(v.flts, 0x80000000), ints: replaceFirst(v.ints, -45) }),
    sceneplayerdata: () => ({ str: 'scene.test', dat: { bits: 0x3f800000 } }),
    ridedata: () => ({ floats: replaceFirst(v.floats, 0x7fc12345) }),
    transformdata: () => ({ str1: 'GamekitEffect.datelier_test' }),
    hairaccessorylocgrp: () => ({
      floats_1: replaceFirst(v.floats_1, 0x40000000),
      ints_F: replaceFirst(v.ints_F, -123),
    }),
  }
  return { ...row, values: { ...v, ...edits[profile]() } }
}

for (const [profile, count, size, hash] of fixtures) {
  const schema = neutralMiscProfiles[profile]
  fixtureTest(
    schema.filename + ': exact binary preservation, edited encrypted export, and project formats',
    async () => {
      assert.equal(profileForFilename(schema.filename), profile)
      assert.equal(profileForFilename(schema.filename.toUpperCase()), profile)
      assert.ok(originalNames.some((name) => name.toLowerCase() === schema.filename.toLowerCase()))
      const source = new Uint8Array(
        await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + schema.filename),
      )
      const { payload, crcProfile } = await decodeGamekit413WithProfile(source)
      assert.equal(crcProfile, schema.crcProfile)
      assert.equal(payload.length, size)
      assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
      const doc = await parseDocument(schema.filename, source, t)
      assert.ok(isStructuredDocument(doc))
      assert.equal(doc.profile, profile)
      assert.equal(doc.rows.length, count)
      assert.equal(new Set(doc.rows.map((r) => r.id)).size, count)
      const original = readStructuredTable(payload, profile as StructuredProfileId, t)
      assert.deepEqual(doc.rows, original)
      assert.deepEqual(writeStructuredTable(original, profile as StructuredProfileId, t), payload)
      assert.deepEqual(
        await makeDocument({ kind: 'structured', doc, rows: doc.rows }, 'dat', t),
        new Uint8Array(source),
      )

      const rows = [editedRow(profile, original[0]), ...original.slice(1)]
      const editedPayload = writeStructuredTable(rows, profile as StructuredProfileId, t)
      assert.notDeepEqual(editedPayload, payload)
      for (const format of ['dat', 'json', 'txt'] as const) {
        const data = await makeDocument({ kind: 'structured', doc, rows }, format, t)
        const imported = await parseDocument(
          format === 'dat' ? schema.filename : 'edited.' + format,
          data,
          t,
        )
        assert.ok(isStructuredDocument(imported))
        assert.equal(imported.profile, profile)
        assert.equal(imported.crcProfile, crcProfile)
        assert.deepEqual(imported.rows, rows)
        if (format === 'dat') {
          const decoded = await decodeGamekit413WithProfile(data)
          assert.deepEqual(decoded.payload, editedPayload)
        }
      }
    },
  )
}

test('uncounted tables preserve fixed row count and virtual positional identity', async () => {
  for (const [profile, count] of [
    ['logongrp', 8],
    ['charcreategrp', 20],
  ] as const) {
    const doc = createDocument(profile + '.dat', profile as StructuredProfileId)
    assert.ok(isStructuredDocument(doc))
    assert.equal(doc.rows.length, count)
    assert.deepEqual(
      doc.rows.map((r) => r.id),
      Array.from({ length: count }, (_, i) => String(i + 1)),
    )
    assert.throws(() => validateStructuredRows(doc.rows.slice(1), profile as StructuredProfileId, t))
    assert.throws(() =>
      validateStructuredRows([...doc.rows, doc.rows[0]], profile as StructuredProfileId, t),
    )
    const plain = writeStructuredTable(doc.rows, profile as StructuredProfileId, t)
    assert.equal(plain.length, (profile === 'charcreategrp' ? 40 : 16) * count + 13)
  }
})

fixtureTest(
  'TransformData keeps both original records sharing id/bin; each exact triple is distinct',
  async () => {
    const doc = await parseDocument(
      'transformdata.dat',
      await readLegacyGamekitFixture('fixtures/local/scryde-high-five/transformdata.dat'),
      t,
    )
    assert.ok(isStructuredDocument(doc))
    const matches = doc.rows.filter((row) => row.values.id === 20001)
    assert.deepEqual(matches.map((r) => r.id).sort(), [
      '20001:0:131',
      '20001:0:138',
      '20001:1:131',
      '20001:1:138',
    ])
    const a = matches[0]
    const modified = editedRow('transformdata', a)
    const rows = doc.rows.map((r) => (r.id === a.id ? modified : r))
    const output = writeStructuredTable(rows, 'transformdata' as StructuredProfileId, t)
    assert.deepEqual(readStructuredTable(output, 'transformdata' as StructuredProfileId, t), rows)
  },
)
