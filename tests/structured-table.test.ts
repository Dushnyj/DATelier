import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import {
  createStructuredRow,
  readStructuredTable,
  validateStructuredRow,
  validateStructuredRows,
  writeStructuredTable,
  sameStructured,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import { MAX_TEXT } from '../src/model.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const fixtures = [
  ['npcname', 'e', 11503, 326656, '4b01750a594b3ed32b69b7dda6a98d80c06012dbd55b65af26121421a94b8d5c'],
  ['npcname', 'ru', 11503, 333367, '62b088317046300d3e7cc756ab1330aae33a6a67abb3f1fcb63b3e6d6e82b97b'],
  ['skillname', 'e', 73049, 13271791, '31229713da8e516da7f1fd34b0e31a565569a84613eb316bf7c813f6eeae9f03'],
  ['skillname', 'ru', 73049, 24317774, '4c424286c661d36d0b7a24a631237654b2cc893c4122a78293f439bc58fcf4bb'],
  ['itemname', 'e', 25450, 6193750, 'b42d0e7d32d8940715735cfc85985f43fc87c570a0a8949a7787b1a8236cceb2'],
  ['itemname', 'ru', 25450, 9551824, '673c578f8434e480c06dd626ca2ea30f1653b56e181217ff63956129bd297c21'],
  ['gametip', 'e', 254, 44784, '01c027c4e2eb614ffd8f7feef7cb71290d5dae19e6d747b7597eef7a5e8c208d'],
  ['gametip', 'ru', 254, 78630, 'd8a872341967cd5038f5689006e2f360ad0bdc58bbb378e6d2fa9d4a5396c6ea'],
] as const

for (const [profile, lang, count, size, hash] of fixtures) {
  const name = profile + '-' + lang + '.dat'
  fixtureTest(name + ': complete DAT reserialization and edit preserve all records and bytes', async () => {
    const original = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
    const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
    assert.equal(crcProfile, 'GamekitData413')
    assert.equal(payload.length, size)
    assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
    const rows = readStructuredTable(payload, profile, t)
    assert.equal(rows.length, count)
    assert.equal(new Set(rows.map((r) => r.id)).size, count)
    assert.deepEqual(writeStructuredTable(rows, profile, t), payload)

    if (profile === 'skillname') {
      assert.equal(new Set(rows.map((r) => r.values.id)).size, 9917)
      assert.ok(rows.every((r) => r.id === r.values.id + ':' + r.values.level))
      if (lang === 'ru')
        for (const level of [1, 2, 3])
          assert.deepEqual(rows.find((r) => r.id === '92900:' + level)?.values.desc_add2, {
            text: 'none\0',
            mode: 'a',
            terminated: true,
          })
    }
    if (profile === 'npcname') {
      assert.deepEqual(rows[0].values.rgb, [156, 232, 169])
      assert.ok(rows.every((r) => r.values.reserved1 === 255))
      if (lang === 'e')
        assert.deepEqual(rows.find((r) => r.id === '579')?.values.name, {
          text: 'Sweet Juices\0',
          mode: 'u',
          terminated: true,
        })
    }
    if (profile === 'itemname') {
      const row = rows.find((r) => r.id === '356')!
      assert.equal(row.values.supercnt0, 1)
      assert.deepEqual(row.values.set_ids, ['2414', '2438', '2462'])
      assert.equal(rows[0].values.popup, -1)
      assert.equal((rows[0].values.unk1 as number[]).length, 9)
    }
    if (profile === 'gametip')
      assert.deepEqual([...new Set(rows.map((r) => r.values.enable))].sort(), [0, 1])

    // Force a real re-encode of an edited record, not cached original bytes.
    const field = getStructuredProfile(profile).summaryField
    const edit = {
      ...rows[0],
      values: {
        ...rows[0].values,
        [field]:
          profile === 'itemname'
            ? 'Новая 🌙'
            : { text: 'Новая 🌙\0', mode: 'u' as const, terminated: true },
      },
    }
    const changed = [edit, ...rows.slice(1)]
    const reopened = readStructuredTable(writeStructuredTable(changed, profile, t), profile, t)
    assert.ok(reopened.every((r, i) => sameStructured(r, changed[i])))
    // Encrypt/decrypt a real edited sample per locale. Full original payload re-encode
    // above covers all records; sampling keeps automated CI bounded for 73k skills.
    const sample = changed.slice(0, 16)
    const encrypted = await encodeGamekit413(writeStructuredTable(sample, profile, t), crcProfile)
    const restored = await decodeGamekit413WithProfile(encrypted)
    assert.equal(restored.crcProfile, crcProfile)
    assert.deepEqual(readStructuredTable(restored.payload, profile, t), sample)
  })
}

test('compound keys support same skill ID with distinct uint32 levels and safe exact values', () => {
  const a = createStructuredRow('skillname', [0xffffffff, 0xfffffffe])
  const b = createStructuredRow('skillname', [0xffffffff, 0xffffffff], a)
  assert.equal(a.id, '4294967295:4294967294')
  assert.equal(b.id, '4294967295:4294967295')
  assert.deepEqual(readStructuredTable(writeStructuredTable([a, b], 'skillname', t), 'skillname', t), [
    a,
    b,
  ])
  assert.throws(() => writeStructuredTable([a, a], 'skillname', t))
  assert.throws(() => writeStructuredTable([{ ...a, id: b.id }], 'skillname', t))
  assert.throws(() => createStructuredRow('skillname', [1]))
})

test('item Unicode byte lengths and independent counts; duplicate arrays are separately owned', () => {
  const a = createStructuredRow('itemname', [1])
  a.values.name = 'Я🌙\ufeff\0'
  a.values.popup = -2147483648
  a.values.supercnt0 = 17
  a.values.set_ids = ['1,2', '3\0', '🌙']
  a.values.unk1 = [0, 255, 1, 2, 3, 4, 5, 6, 7]
  a.values.set_extra_ids = ['5']
  a.values.supercnt1 = 65535
  a.values.unk2 = 0xffffffff
  const p = writeStructuredTable([a], 'itemname', t)
  assert.equal(new DataView(p.buffer).getUint32(8, true), (a.values.name as string).length * 2)
  assert.equal(validateStructuredRow(a, 'itemname', t), p.length - 4 - 13)
  assert.deepEqual(readStructuredTable(p, 'itemname', t), [a])
  const duplicate = createStructuredRow('itemname', [2], a)
  assert.equal(duplicate.id, '2')
  ;(duplicate.values.unk1 as number[])[0] = 42
  assert.equal((a.values.unk1 as number[])[0], 0)
  ;(duplicate.values.set_ids as string[])[0] = 'modified'
  assert.equal((a.values.set_ids as string[])[0], '1,2')
})

test('strict validation of bounds, complete field sets, canonical ASCF, UTF16, array lengths and trailer', () => {
  const row = createStructuredRow('itemname', [1])
  const bad = (key: string, value: unknown) =>
    ({ ...row, values: { ...row.values, [key]: value } }) as StructuredRow
  for (const sample of [
    bad('id', -1),
    bad('id', 0x100000000),
    bad('popup', 0x80000000),
    bad('unk2', 1.25),
    bad('name', '\ud800'),
    bad('description', { text: 'Кот', mode: 'a', terminated: false }),
    bad('description', { text: 'x\0', mode: 'a', terminated: false }),
    bad('description', { text: 'x'.repeat(MAX_TEXT + 1), mode: 'u', terminated: true }),
    bad('description', { text: 'a', mode: 'a', terminated: true, extra: 1 }),
    bad('unk1', [0]),
    bad('unk1', new Array(9).fill(256)),
    bad('set_ids', [1]),
    bad('set_ids', new Array(100001).fill('')),
    bad('mystery', 2),
    bad(
      'set_ids',
      Array.from({ length: 2 }, () => undefined),
    ),
    { ...row, values: { ...row.values, name: undefined } } as unknown as StructuredRow,
  ])
    assert.throws(() => validateStructuredRows([sample], 'itemname', t))
  const valid = writeStructuredTable([row], 'itemname', t)
  assert.throws(() => readStructuredTable(valid.slice(0, -1), 'itemname', t))
  assert.throws(() => readStructuredTable(Uint8Array.from([...valid, 0]), 'itemname', t))
  const odd = valid.slice()
  new DataView(odd.buffer).setUint32(8, 3, true)
  assert.throws(() => readStructuredTable(odd, 'itemname', t))
  const huge = valid.slice()
  new DataView(huge.buffer).setUint32(8, 0xffffffff, true)
  assert.throws(() => readStructuredTable(huge, 'itemname', t))
  const badTrailer = valid.slice()
  badTrailer[badTrailer.length - 2] ^= 1
  assert.throws(() => readStructuredTable(badTrailer, 'itemname', t))
})
