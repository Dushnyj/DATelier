import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { BinaryReader, BinaryWriter, packedCountSize } from '../src/binary.ts'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import {
  createStructuredRow,
  floatFromBits,
  floatToBits,
  formatFloat32,
  isFloat32Value,
  MAX_STRUCTURED_INT_LIST,
  readStructuredTable,
  structuredKey,
  structuredText,
  structuredValueEqual,
  validateStructuredRows,
  writeStructuredTable,
} from '../src/structuredTable.ts'
import { MAX_TEXT } from '../src/model.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const ascii = (text: string, terminated = true) => ({ text, mode: 'a' as const, terminated })
const wide = (text: string, terminated = true) => ({ text, mode: 'u' as const, terminated })

// Independent original Python 413 decoder and CRC checks (not the JS writer).
const fixtures = [
  [
    'huntingzone',
    'e',
    290,
    14885,
    'GamekitData413',
    '05002414e661a1728ba36e8b3e0986f1ab571475dee13dc26ddc944e599b1807',
  ],
  [
    'huntingzone',
    'ru',
    290,
    14885,
    'GamekitData413',
    '05002414e661a1728ba36e8b3e0986f1ab571475dee13dc26ddc944e599b1807',
  ],
  [
    'raiddata',
    'e',
    274,
    82378,
    'GamekitData413',
    '692a6aa7edfab78fdd93e7a5d3e616777a399c75500133d084c4d9ca92a90e52',
  ],
  [
    'raiddata',
    'ru',
    274,
    82378,
    'GamekitData413',
    '692a6aa7edfab78fdd93e7a5d3e616777a399c75500133d084c4d9ca92a90e52',
  ],
  [
    'actionname',
    'e',
    203,
    39088,
    'Lineage2Ver413',
    '924865616809ad86f93dee1aa18943700f6f14293ff64e862877b6299504a886',
  ],
  [
    'actionname',
    'ru',
    203,
    53250,
    'Lineage2Ver413',
    '248733340b434013e7bf743210c17730c2d492743ce811b362643f2dc4ccb816',
  ],
  [
    'commandname',
    'e',
    174,
    3293,
    'Lineage2Ver413',
    '8dafd9982b7b7bd1ea2f20e083656eee8a00c3b349b84b2ec60a547419de83ac',
  ],
  [
    'commandname',
    'ru',
    174,
    3293,
    'Lineage2Ver413',
    '8dafd9982b7b7bd1ea2f20e083656eee8a00c3b349b84b2ec60a547419de83ac',
  ],
] as const

for (const [profile, lang, count, size, crc, hash] of fixtures) {
  fixtureTest(profile + '-' + lang + ': exact legacy roundtrip and encrypted edited payload', async () => {
    const original = await readLegacyGamekitFixture(
      'fixtures/local/scryde-high-five/' + profile + '-' + lang + '.dat',
    )
    const { payload, crcProfile } = await decodeGamekit413WithProfile(original)
    assert.equal(crcProfile, crc)
    const schema = getStructuredProfile(profile)
    assert.equal(schema.crcProfile, crc)
    assert.equal(payload.length, size)
    assert.equal(createHash('sha256').update(payload).digest('hex'), hash)
    const rows = readStructuredTable(payload, profile, t)
    assert.equal(rows.length, count)
    assert.equal(new Set(rows.map((r) => r.id)).size, count)
    assert.deepEqual(writeStructuredTable(rows, profile, t), payload)
    const v = rows[0].values
    if (profile === 'huntingzone') {
      assert.equal(v.name && structuredText(v.name), 'Dion Territory')
      assert.deepEqual(v.loc_x, { bits: 0 })
      assert.deepEqual(rows[1].values.loc_x, { bits: 1195739136 })
      assert.deepEqual(rows[1].values.loc_y, { bits: 1209325056 })
      assert.deepEqual(rows[1].values.loc_z, { bits: 3307601920 })
    } else if (profile === 'raiddata') {
      assert.equal(v.npc_id, 29001)
      assert.equal(v.npc_level, 40)
      assert.deepEqual(v.loc_x, { bits: 3332953088 })
    } else if (profile === 'actionname') {
      assert.equal(v.tag, 1)
      assert.equal(v.type, -1)
      assert.deepEqual(v.c, [-2])
      assert.equal(structuredText(v.cmd), lang === 'ru' ? 'Сесть/Встать' : 'Sit/Stand')
      assert.equal(v.desc, 'sitstand')
      const long = rows.find((row) => row.id === '22')!
      assert.equal((long.values.c as number[]).length, 821)
      assert.equal((long.values.c as number[])[0], 14111)
    } else {
      assert.equal(v.id, 0)
      assert.deepEqual(v.name, ascii('loc'))
      assert.equal(rows[0].id, '@loc')
      const a = rows.find((r) => r.id === '@a')!,
        attack = rows.find((r) => r.id === '@attack')!
      assert.ok(a && attack)
      assert.notEqual(a.id, attack.id)
      assert.equal(a.values.id, attack.values.id)
      assert.equal(a.values.nbr, attack.values.nbr)
      assert.equal(new Set(rows.map((r) => r.values.id)).size, 152)
      assert.equal(new Set(rows.map((r) => String(r.values.id) + ':' + String(r.values.nbr))).size, 152)
    }
    const changed = rows.map((r, i) => {
      if (i !== 0) return r
      const values = { ...r.values }
      if (profile === 'huntingzone' || profile === 'raiddata') {
        values.loc_x = { bits: 0x80000000 }
        values.loc_y = { bits: 0x7f800123 }
      } else if (profile === 'actionname') {
        values.c = Array.from({ length: 8192 }, (_, i) => (i % 2 ? -17 : 0x7fffffff))
        values.name = wide('Исправлено 🌙')
      } else {
        values.name = wide('loc_modified')
        values.nbr = 27
      }
      return { id: structuredKey(profile, values), values }
    })
    const edited = writeStructuredTable(changed, profile, t)
    assert.notDeepEqual(edited, payload)
    const encrypted = await encodeGamekit413(edited, crc)
    const decoded = await decodeGamekit413WithProfile(encrypted)
    assert.equal(decoded.crcProfile, crc)
    assert.deepEqual(decoded.payload, edited)
    assert.deepEqual(readStructuredTable(decoded.payload, profile, t), changed)
  })
}

test('legacy packed CNTR and ASCF prefixes cross six- and seven-bit boundaries canonically', () => {
  // Byte vectors generated independently by legacy l2asm CNT/ASCF synthetic DDF definitions.
  for (const [count, hex] of [
    [0, '00'],
    [1, '01'],
    [63, '3f'],
    [64, '4001'],
    [127, '7f01'],
    [128, '4002'],
    [8191, '7f7f'],
    [8192, '408001'],
    [16383, '7fff01'],
    [16384, '408002'],
    [100000, '609a0c'],
  ] as const) {
    const writer = new BinaryWriter()
    writer.packedCount(count)
    assert.equal(Buffer.from(writer.finish()).toString('hex'), hex)
    assert.equal(packedCountSize(count), hex.length / 2)
    const reader = new BinaryReader(Buffer.from(hex, 'hex'))
    assert.equal(reader.packedCount(MAX_STRUCTURED_INT_LIST), count)
    assert.equal(reader.remaining, 0)
  }
  for (const invalid of ['80', '4000', '408000', '4080', 'ffffffffffffff7f', '609b0c']) {
    assert.throws(() => new BinaryReader(Buffer.from(invalid, 'hex')).packedCount(MAX_STRUCTURED_INT_LIST))
  }
  for (const [n, prefix] of [
    [63, '3f'],
    [64, '4001'],
    [8191, '7f7f'],
    [8192, '408001'],
    [MAX_TEXT, '7eff01'],
  ] as const) {
    const writer = new BinaryWriter()
    const value = ascii('x'.repeat(n), false)
    writer.ascf(value)
    const encoded = writer.finish()
    assert.equal(Buffer.from(encoded.subarray(0, prefix.length / 2)).toString('hex'), prefix)
    assert.deepEqual(new BinaryReader(encoded).ascf(true), value)
  }
})

test('FLOAT values preserve exact raw IEEE754 including negative zero and NaN bits', () => {
  for (const bits of [0, 0x80000000, 0x3dcccccd, 1, 0x7f800000, 0xff800000, 0x7f800001, 0x7fc01234]) {
    const v = { bits }
    assert.ok(isFloat32Value(v))
    assert.ok(structuredValueEqual(v, JSON.parse(JSON.stringify(v))))
    assert.equal(structuredText(v), formatFloat32(v))
    const row = createStructuredRow('huntingzone', [99])
    row.values.loc_x = v
    const saved = writeStructuredTable([row], 'huntingzone', t)
    assert.deepEqual(readStructuredTable(saved, 'huntingzone', t), [row])
    const f = floatFromBits(bits)
    if (!Number.isNaN(f)) assert.equal(floatToBits(Number(formatFloat32(v))), bits)
  }
  assert.equal(formatFloat32({ bits: 0x80000000 }), '-0')
  assert.equal(formatFloat32({ bits: 0x3dcccccd }), '0.1')
  assert.ok(!structuredValueEqual({ bits: 0 }, { bits: 0x80000000 }))
  assert.ok(!structuredValueEqual({ bits: 0x7fc00000 }, { bits: 0x7fc01234 }))
})

test('command aliases are exact independent identities, including same numeric ID/nbr; reject empty or malformed keys', () => {
  const a = createStructuredRow('commandname', ['a'])
  const attack = createStructuredRow('commandname', ['attack'], a)
  assert.equal(a.id, '@a')
  assert.equal(attack.id, '@attack')
  assert.deepEqual(a.values.name, ascii('a'))
  assert.deepEqual(attack.values.name, ascii('attack'))
  a.values.id = attack.values.id = 8
  a.values.nbr = attack.values.nbr = 9
  assert.deepEqual(
    readStructuredTable(writeStructuredTable([a, attack], 'commandname', t), 'commandname', t),
    [a, attack],
  )
  assert.throws(() => writeStructuredTable([a, a], 'commandname', t))
  const unicode = createStructuredRow('commandname', ['помощь'], attack)
  assert.equal(unicode.id, '@' + encodeURIComponent('помощь'))
  assert.deepEqual(unicode.values.name, wide('помощь'))
  assert.equal(structuredKey('commandname', { ...a.values, name: wide('a', false) }), '@a')
  for (const name of ['', 'a b', 'a\0b', 'a\nb', '\ud800'])
    assert.throws(() => createStructuredRow('commandname', [name]))
})

test('invalid FLOAT raw bits and signed dynamic array items/count reject before writing', () => {
  const zone = createStructuredRow('huntingzone', [1])
  for (const invalid of [
    { bits: -1 },
    { bits: 1.5 },
    { bits: 0x100000000 },
    { bits: 0, extra: true },
    1,
    '1',
  ]) {
    zone.values.loc_x = invalid as never
    assert.throws(() => validateStructuredRows([zone], 'huntingzone', t))
  }
  const action = createStructuredRow('actionname', [1])
  for (const c of [
    [0x80000000],
    [-2147483649],
    [1.5],
    ['0'],
    new Array(MAX_STRUCTURED_INT_LIST + 1).fill(0),
  ]) {
    action.values.c = c as never
    assert.throws(() => validateStructuredRows([action], 'actionname', t))
  }
})
