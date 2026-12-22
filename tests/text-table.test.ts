import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { decodeGamekit413, decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import {
  blankTextRow,
  patchText,
  readTextTable,
  validateTextRows,
  writeTextTable,
} from '../src/textTable.ts'
import { MAX_ROWS, MAX_TEXT } from '../src/model.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const fixtures = [
  [
    'classinfo-e.dat',
    12,
    4581,
    'b5c1a0cbb1a81794c0716ed62bb2a467dd731581486007c3664dccffcc26d565',
    'Lineage2Ver413',
  ],
  [
    'classinfo-ru.dat',
    12,
    8288,
    '35aa768670a506f8559e93b4649463681852200d2cc616bd4741a3be0ab936fb',
    'Lineage2Ver413',
  ],
  [
    'instantzonedata-e.dat',
    187,
    4939,
    '859c532fe70f5b05d4c6796c58a436f6d90756e3da68faff7c4df245b5ad125c',
    'Lineage2Ver413',
  ],
  [
    'instantzonedata-ru.dat',
    187,
    4939,
    '859c532fe70f5b05d4c6796c58a436f6d90756e3da68faff7c4df245b5ad125c',
    'Lineage2Ver413',
  ],
  [
    'npcstring-e.dat',
    6341,
    299925,
    '9939eecd87338ca78a6b17156f56e68541b866b4cbecda8e89195c972be3c77b',
    'GamekitData413',
  ],
  [
    'npcstring-ru.dat',
    6341,
    522968,
    '55236bb19da8ed2a18fe635e6e9f352698a653beb0cfbec258df0895e9b2dfde',
    'GamekitData413',
  ],
  [
    'sysstring-e.dat',
    3674,
    83286,
    '329973492559f80544c565e2de07243ced804b864cd09cdd9cbccb36423597c0',
    'GamekitData413',
  ],
  [
    'sysstring-ru.dat',
    3674,
    144510,
    'c16d56d784bae1fc09c293b724e481075d060446101bf54960aca30d8a64bd77',
    'GamekitData413',
  ],
] as const

for (const [name, count, size, hash, profile] of fixtures) {
  fixtureTest(
    `${name}: legacy payload, every record reserialized identically, encrypted edit preserves untouched rows and CRC profile`,
    async () => {
      const original = await readLegacyGamekitFixture('fixtures/local/scryde-high-five/' + name)
      const decoded = await decodeGamekit413WithProfile(original)
      // Independently computed from the legacy Python decoder, including the exact trailer.
      assert.equal(decoded.payload.length, size)
      assert.equal(createHash('sha256').update(decoded.payload).digest('hex'), hash)
      assert.equal(decoded.crcProfile, profile)
      const rows = readTextTable(decoded.payload, t)
      assert.equal(rows.length, count)
      assert.deepEqual(writeTextTable(rows, t), decoded.payload)
      assert.equal(rows.filter((row) => row.text === '').length, name.startsWith('npcstring') ? 2 : 0)

      const edit = { ...rows[0], ...patchText(rows[0], rows[0].text + ' 🌙') }
      const changed = [edit, ...rows.slice(1)]
      const exported = Buffer.from(await encodeGamekit413(writeTextTable(changed, t), decoded.crcProfile))
      // All envelopes, including legacy checksums, retain the actual Gamekit header; independently verify the CRC.
      assert.equal(exported.subarray(0, 28).toString('utf16le'), 'GamekitData413')
      assert.equal(
        exported.readUInt32LE(exported.length - 8),
        crc32(Buffer.concat([Buffer.from(profile, 'utf16le'), exported.subarray(28, -20)])),
      )
      const reopened = await decodeGamekit413WithProfile(exported)
      assert.equal(reopened.crcProfile, profile)
      assert.deepEqual(readTextTable(reopened.payload, t), changed)
    },
  )
}

test('supports both ASCF modes and explicit terminators, encoding changes to Unicode only when necessary', () => {
  const rows = [
    { id: 0, text: '', mode: 'a', terminated: false },
    { id: 1, text: '', mode: 'u', terminated: true },
    { id: 0xffffffff, text: 'ÿé', mode: 'a', terminated: false },
    { id: 3, text: 'Кот 🌙', mode: 'u', terminated: true },
    { id: 4, text: 'a'.repeat(63), mode: 'a', terminated: true },
    { id: 5, text: 'b'.repeat(MAX_TEXT), mode: 'u', terminated: true },
    { id: 6, text: '', mode: 'u', terminated: false },
    { id: 7, text: '', mode: 'a', terminated: true },
  ] as const
  assert.deepEqual(readTextTable(writeTextTable([...rows], t), t), rows)
  assert.deepEqual(patchText(rows[0], 'A'), { text: 'A', terminated: true })
  assert.deepEqual(patchText(rows[0], 'Кот'), { text: 'Кот', mode: 'u', terminated: true })
  assert.deepEqual(patchText(rows[2], 'A'), { text: 'A' })
  assert.deepEqual(patchText(rows[3], 'A'), { text: 'A' })
  assert.deepEqual(blankTextRow(123, 'a'), { id: 123, text: '', mode: 'a', terminated: false })
  assert.deepEqual(blankTextRow(123), { id: 123, text: '', mode: 'u', terminated: false })
})

test('ASCF preserves an unterminated UTF16 BOM and Latin-1 bytes; rejects malformed and noncanonical lengths', () => {
  const trailer = Buffer.from('0c536166655061636b61676500', 'hex')
  // Two rows: literal Latin-1 byte 0x80 (not Windows-1252 Euro), and UTF16LE BOM + A.
  const raw = Buffer.concat([Buffer.from('020000000100000001800200000082fffe4100', 'hex'), trailer])
  const rows = readTextTable(raw, t)
  assert.deepEqual(rows, [
    { id: 1, text: '\u0080', mode: 'a', terminated: false },
    { id: 2, text: '\uFEFFA', mode: 'u', terminated: false },
  ])
  assert.deepEqual(Buffer.from(writeTextTable(rows, t)), raw)
  // Unpaired surrogate, compact prefix with an unnecessary second byte,
  // and a declared string length greater than available input.
  for (const body of ['8100d8', '410061', '7fff61']) {
    const invalid = Buffer.concat([Buffer.from('0100000001000000' + body, 'hex'), trailer])
    assert.throws(() => readTextTable(invalid, t))
  }
})

test('rejects duplicate IDs, invalid ID and ASCF metadata, malformed and oversized rows, bad trailer and trailing bytes', () => {
  const row = blankTextRow(1)
  for (const invalid of [
    [row, row],
    [{ ...row, id: -1 }],
    [{ ...row, id: 0x100000000 }],
    [{ ...row, id: 1.5 }],
    [{ ...row, text: 'Кот', mode: 'a' as const }],
    [{ ...row, text: 'a\0b' }],
    [{ ...row, text: '\ud800' }],
    [{ ...row, text: 'a'.repeat(MAX_TEXT + 1) }],
    Array.from({ length: MAX_ROWS + 1 }, (_, id) => blankTextRow(id)),
  ]) {
    assert.throws(() => validateTextRows(invalid, t))
    assert.throws(() => writeTextTable(invalid, t))
  }
  const valid = writeTextTable([row], t)
  assert.throws(() => readTextTable(valid.subarray(0, -1), t))
  assert.throws(() => readTextTable(new Uint8Array([...valid, 0]), t))
  const badTrailer = valid.slice()
  badTrailer[badTrailer.length - 2] ^= 1
  assert.throws(() => readTextTable(badTrailer, t))
  const badCount = valid.slice()
  new DataView(badCount.buffer).setUint32(0, 0xffffffff, true)
  assert.throws(() => readTextTable(badCount, t))
  const dup = writeTextTable([row, blankTextRow(2)], t)
  new DataView(dup.buffer).setUint32(9, 1, true)
  assert.throws(() => readTextTable(dup, t))
})

test('keeps strict checksum validation for legacy-profile envelopes', async () => {
  const envelope = await encodeGamekit413(Uint8Array.of(1, 2, 3), 'Lineage2Ver413')
  assert.deepEqual(await decodeGamekit413(envelope), Uint8Array.of(1, 2, 3))
  const bodyChanged = envelope.slice()
  bodyChanged[32] ^= 1
  await assert.rejects(decodeGamekit413WithProfile(bodyChanged), /CRC32 mismatch/)
  const crcChanged = envelope.slice()
  crcChanged[crcChanged.length - 8] ^= 1
  await assert.rejects(decodeGamekit413WithProfile(crcChanged), /CRC32 mismatch/)
  const headerChanged = envelope.slice()
  headerChanged.set(Buffer.from('Lineage2Ver413', 'utf16le'))
  await assert.rejects(decodeGamekit413WithProfile(headerChanged), /Invalid container header/)
})
