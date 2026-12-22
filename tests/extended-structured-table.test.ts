import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
// Payload hashes independently obtained from the legacy Python codec
// (including its 413 RSA/zlib decoder with independently checked legacy CRC).
const fixtures = [
  [
    'castlename',
    'e',
    83,
    7457,
    'Lineage2Ver413',
    '6b1219e8a10ba0134b9fa4539f7fae0c2f39451970d14b6a0b2c7c9aaa71a7bf',
  ],
  [
    'castlename',
    'ru',
    83,
    7457,
    'Lineage2Ver413',
    '6b1219e8a10ba0134b9fa4539f7fae0c2f39451970d14b6a0b2c7c9aaa71a7bf',
  ],
  [
    'servername',
    'e',
    131,
    3112,
    'GamekitData413',
    '802412c4c6740cb190c531e7176ed03b589acf1d81b7de87e2de4fa0a49cfcdb',
  ],
  [
    'servername',
    'ru',
    131,
    3776,
    'GamekitData413',
    '136e3e5bdbdc9dec2fe6d9041b07a960f8462ff9cd1d4c16f6494cc5aa21e09a',
  ],
  [
    'staticobject',
    'e',
    1363,
    44013,
    'Lineage2Ver413',
    'a67399cbf6ec92633fdc76381c479305b9b1f840244ec67fb36839d1bc000aeb',
  ],
  [
    'staticobject',
    'ru',
    1363,
    50043,
    'Lineage2Ver413',
    '0a9a96dfdeaa5f8a60f0156dbdb22629b65291af0ff749479b8edeeb6db7a57f',
  ],
  [
    'productname',
    'e',
    1074,
    155129,
    'Lineage2Ver413',
    'a162e54f00049875d0617d1e58d8d004f8c859f74dba52a43b13f9f0fa4b9b65',
  ],
  [
    'productname',
    'ru',
    1074,
    155129,
    'Lineage2Ver413',
    'a162e54f00049875d0617d1e58d8d004f8c859f74dba52a43b13f9f0fa4b9b65',
  ],
  [
    'hennagrp',
    'e',
    216,
    18953,
    'GamekitData413',
    'ceca1a70d1feb652dc874627b21859b2c13e7ca7539b60c29b5e275c7ede4dbb',
  ],
  [
    'hennagrp',
    'ru',
    216,
    18953,
    'GamekitData413',
    'ceca1a70d1feb652dc874627b21859b2c13e7ca7539b60c29b5e275c7ede4dbb',
  ],
  [
    'symbolname',
    'e',
    13,
    451,
    'Lineage2Ver413',
    '7c758d05312599c1daba24eaf07921e5b9def51253bcaf5fb8c9e103c275c226',
  ],
  [
    'symbolname',
    'ru',
    13,
    451,
    'Lineage2Ver413',
    '7c758d05312599c1daba24eaf07921e5b9def51253bcaf5fb8c9e103c275c226',
  ],
] as const

const ascii = (text: string, terminated = true) => ({ text, mode: 'a' as const, terminated })
const wide = (text: string, terminated = true) => ({ text, mode: 'u' as const, terminated })
for (const [profile, lang, count, size, crc, hash] of fixtures) {
  const name = profile + '-' + lang + '.dat'
  fixtureTest(name + ': full legacy payload, reserialization and edited DAT are exact', async () => {
    const original = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
    const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
    assert.equal(crcProfile, crc)
    const descriptor = getStructuredProfile(profile)
    assert.equal(descriptor.crcProfile, crc)
    assert.equal(payload.length, size)
    assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
    const rows = readStructuredTable(payload, profile, t)
    assert.equal(rows.length, count)
    assert.equal(new Set(rows.map((r) => r.id)).size, count)
    assert.deepEqual(
      rows
        .map((r) => Object.keys(r.values))
        .every((keys) => JSON.stringify(keys) === JSON.stringify(descriptor.fields.map((f) => f.key))),
      true,
    )
    assert.deepEqual(writeStructuredTable(rows, profile, t), payload)

    // Assert representative records against the independent DDF layout.
    const v = rows[0].values
    if (profile === 'castlename') {
      assert.deepEqual(v, {
        nbr: 0,
        tag: 1,
        id: 1,
        castle_name: ascii('Gludio Castle'),
        location: ascii('Gludio'),
        desc: ascii('', false),
        extra1: ascii('', false),
        extra2: ascii('', false),
        extra3: ascii('', false),
        extra4: ascii('', false),
      })
      const extra = rows.find((r) => JSON.stringify(r.values.extra1).includes('territorywaricon_gludio'))!
      assert.deepEqual(extra.values.extra1, ascii('patch.Clan_DF_territorywaricon_gludio'))
      assert.deepEqual(extra.values.extra2, ascii('patch.Clan_DF_territorywaricon_gludio_penalty'))
      assert.deepEqual(extra.values.extra3, ascii('L2UI_CT1.Guidewnd_DF_territorywaricon_gludio'))
      assert.deepEqual(extra.values.extra4, ascii('Gludio Guardian'))
      assert.ok(rows.every((r, i) => r.values.nbr === i && r.values.tag === 1))
    } else if (profile === 'servername') {
      assert.deepEqual(v, {
        server_id: 0,
        tag: 1,
        server_name: ascii('Test Latina'),
        server_desc: ascii('', false),
      })
      assert.ok(rows.every((r) => r.values.tag === 1))
      assert.deepEqual(
        rows.find((r) => r.id === '65')?.values.server_name,
        lang === 'ru' ? wide('Недоступен') : ascii('Not Available'),
      )
    } else if (profile === 'staticobject') {
      assert.deepEqual(v, { id: 17220001, name: lang === 'ru' ? 'Дверь Зала Клана' : 'Clan Hall Door' })
    } else if (profile === 'productname') {
      assert.deepEqual(v, {
        id: 1080001,
        name: 'Small fortuna box',
        str: ascii('', false),
        icon: 'br_cashtex.item.br_cash_lucky_box_i00',
      })
    } else if (profile === 'hennagrp') {
      assert.deepEqual(v, {
        id: 1,
        dye_id: 4445,
        name: ascii('Symbol of Strength'),
        icon: ascii('icon.etc_str_symbol_i00'),
        symbol_add_name: ascii('Str+1 Con-3'),
        symbol_add_desc: ascii('Str+1 Con-3'),
      })
    } else {
      assert.deepEqual(v, { id: 1, filename: ascii('smile'), alias: ascii('symbol.imoticon001'), UNK_0: 1 })
    }

    // Encode the whole changed file, not just an isolated row or cached bytes.
    // Unicode strings retain exact whitespace and an embedded NUL; ASCF stores its
    // mode and final terminator independently from the text.
    const summary = descriptor.summaryField
    const kind = descriptor.fields.find((f) => f.key === summary)!.kind
    const editedValue = kind === 'unicode' ? 'Проверка 🌙\0' : wide('Проверка 🌙\0', true)
    const changed = [{ ...rows[0], values: { ...v, [summary]: editedValue } }, ...rows.slice(1)]
    const editedPayload = writeStructuredTable(changed, profile, t)
    assert.notDeepEqual(editedPayload, payload)
    const encoded = await encodeGamekit413(editedPayload, crcProfile)
    const restored = await decodeGamekit413WithProfile(encoded)
    assert.equal(restored.crcProfile, crc)
    assert.deepEqual(restored.payload, editedPayload)
    assert.deepEqual(readStructuredTable(restored.payload, profile, t), changed)

    // New and duplicated records use the same schema with complete keys.
    const fresh = createStructuredRow(profile, [0xffffffff])
    const duplicate = createStructuredRow(profile, [0xfffffffe], changed[0])
    assert.equal(fresh.id, '4294967295')
    assert.equal(duplicate.id, '4294967294')
    const created = [...changed, fresh, duplicate]
    validateStructuredRows(created, profile, t)
    assert.deepEqual(readStructuredTable(writeStructuredTable(created, profile, t), profile, t), created)
    assert.throws(() => writeStructuredTable([...created, duplicate], profile, t))
  })
}
