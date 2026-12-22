import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { crc32 } from 'node:zlib'
import {
  DAT_CONTAINERS,
  decodeDatContainer,
  detectDatContainer,
  encodeDatContainer,
  unsupportedDatHeader,
  validContainer,
} from '../src/datContainer.ts'
import { CLASSIC_DAT_CONTAINERS } from '../src/lineageClassic.ts'
import { MAX_BYTES } from '../src/model.ts'

const payload = Uint8Array.from({ length: 37 }, (_, i) => (i > 31 ? 0 : (i * 13 + 3) & 255))

// Independently generated with the legacy local l2encdec.exe using synthetic
// data only. It writes GamekitDataNNN, so for these standard vectors its header
// was normalized to Lineage2VerNNN and the CRC was updated using Node's zlib
// CRC implementation (the original encoded body was kept byte-for-byte).
const fixtures = [
  [
    'Lineage2Ver111',
    'TABpAG4AZQBhAGcAZQAyAFYAZQByADEAMQAxAK+8sYab6P3yx9QpPjMAFWp/TEFWq7iNgpfk+c7D0CU6rKysrKwAAAAAAAAAAAAAAABmz2FFAAAAAA==',
  ],
  [
    'Lineage2Ver120',
    'TABpAG4AZQBhAGcAZQAyAFYAZQByADEAMgAwAOX39cPdr72zhZd1Y21fTTMlFxUD/e/d08W3VGJsfoySBwYJCAsAAAAAAAAAAAAAAABtvDQ0AAAAAA==',
  ],
  [
    'Lineage2Ver121',
    'TABpAG4AZQBhAGcAZQAyAFYAZQByADEAMgAxAHJhbFtGNSAvGgn04+7dyLeikZyLdmVQX0o5JBMeDfjncXFxcXEAAAAAAAAAAAAAAABjd/nUAAAAAA==',
  ],
  [
    'Lineage2Ver211',
    'TABpAG4AZQBhAGcAZQAyAFYAZQByADIAMQAxAAYH9RkL/cy9ATLJy6Wd9r0RCiRnwlAhM3Aa5f9GsoviAAAAAAAAAAAAAAAAAAAAAAAOdi1TAAAAAA==',
  ],
  [
    'Lineage2Ver212',
    'TABpAG4AZQBhAGcAZQAyAFYAZQByADIAMQAyACMKZK/8G96A638zuQuj5Jf+xGdPJy7sRyFWxRcO4g7dAAAAAAAAAAAAAAAAAAAAAABRDb6TAAAAAA==',
  ],
] as const

for (const [container, base64] of fixtures) {
  test(`${container} matches independent l2encdec ciphertext, length and standard CRC`, async () => {
    const protocol = container.slice(-3)
    const name = `v${protocol}.dat`
    const fixture = new Uint8Array(Buffer.from(base64, 'base64'))
    const snapshot = fixture.slice()
    const payloadSnapshot = payload.slice()
    assert.equal(detectDatContainer(fixture), container)
    assert.equal(unsupportedDatHeader(fixture), undefined)
    assert.ok(validContainer(container, undefined))
    assert.equal(validContainer(container, 'GamekitData413'), false)
    assert.equal(validContainer(container, 'Lineage2Ver413'), false)

    const progress: string[] = []
    const encoded = await encodeDatContainer(
      payload,
      container,
      undefined,
      (e) => progress.push(e.stage),
      name,
    )
    assert.deepEqual(encoded, fixture)
    assert.deepEqual(payload, payloadSnapshot)
    assert.equal(progress[0], 'encrypt')
    assert.equal(progress.at(-1), 'checksum')
    assert.equal(encoded.length, 28 + payload.length + 20)
    const trailer = Buffer.from(encoded.subarray(-20))
    assert.equal(trailer.readUInt32LE(12), crc32(encoded.subarray(0, -20)))
    assert.deepEqual(trailer.subarray(0, 12), Buffer.alloc(12))
    assert.deepEqual(trailer.subarray(16), Buffer.alloc(4))

    // CRC and header validation must respect a nonzero typed-array offset.
    const backing = new Uint8Array(fixture.length + 7)
    backing.set(fixture, 5)
    const decoded = await decodeDatContainer(backing.subarray(5, 5 + fixture.length), name)
    assert.deepEqual(decoded, { container, payload })
    assert.deepEqual(fixture, snapshot)
    const corrupted = fixture.slice()
    corrupted[28] ^= 0x80
    await assert.rejects(decodeDatContainer(corrupted, name), /CRC32 mismatch/)
    await assert.rejects(decodeDatContainer(fixture.subarray(0, 28), name), /truncated/)
    await assert.rejects(
      encodeDatContainer(payload, container, 'GamekitData413', undefined, name),
      /metadata/,
    )

    const legacy = fixture.slice()
    legacy.fill(0, legacy.length - 20)
    legacy[legacy.length - 1] = 0x64
    assert.deepEqual((await decodeDatContainer(legacy, name)).payload, payload)
  })
}

test('only the seven explicit ordinary container headers are recognized', () => {
  assert.equal(DAT_CONTAINERS.length, 7)
  assert.equal(new Set(DAT_CONTAINERS).size, 7)
  for (const tag of DAT_CONTAINERS) {
    const header = Buffer.from(tag, 'utf16le')
    assert.equal(detectDatContainer(header), tag)
    assert.equal(detectDatContainer(header.subarray(0, 27)), undefined)
    assert.equal(unsupportedDatHeader(header), undefined)
  }
  const unknown = Buffer.from('Lineage2Ver999', 'utf16le')
  assert.equal(detectDatContainer(unknown), undefined)
  assert.equal(unsupportedDatHeader(unknown), 'Lineage2Ver999')
  assert.equal(unsupportedDatHeader(Buffer.from('ordinary raw data')), undefined)
  assert.equal(validContainer('Lineage2Ver999', undefined), false)
})

test('121 uses the real basename including extension, ASCII case-insensitively', async () => {
  const container = 'Lineage2Ver121'
  const name = 'v121.dat'
  const expected = new Uint8Array(Buffer.from(fixtures[2][1], 'base64'))
  assert.deepEqual(await encodeDatContainer(payload, container, undefined, undefined, 'V121.DAT'), expected)
  assert.deepEqual((await decodeDatContainer(expected, 'folder\\V121.DAT')).payload, payload)
  await assert.rejects(decodeDatContainer(expected), /filename is required/)
  await assert.rejects(encodeDatContainer(payload, container), /filename is required/)

  const rename = 'changed.dat'
  assert.notDeepEqual((await decodeDatContainer(expected, rename)).payload, payload)
  const renamed = await encodeDatContainer(payload, container, undefined, undefined, rename)
  assert.notDeepEqual(renamed, expected)
  assert.deepEqual((await decodeDatContainer(renamed, rename)).payload, payload)
  assert.notDeepEqual((await decodeDatContainer(renamed, name)).payload, payload)
})

test('classic DAT codecs preserve every block boundary and trailing zero byte without padding', async () => {
  for (const container of CLASSIC_DAT_CONTAINERS) {
    for (let length = 0; length <= 41; length++) {
      const sample = Uint8Array.from({ length }, (_, i) => (i < length - 8 ? (i * 37 + 3) & 255 : 0))
      const encoded = await encodeDatContainer(sample, container, undefined, undefined, 'sample.dat')
      assert.equal(encoded.length, length + 48)
      assert.deepEqual((await decodeDatContainer(encoded, 'sample.dat')).payload, sample)
    }
  }
})

// Separate long reference vectors cross the 16-bit position counter wrap in
// 120 and include multiple full 211/212 blocks and trailing zero bytes.
const longReferences = [
  ['Lineage2Ver120', '0c8ba88af2581dd290ba0fed847daaf44788f658f359979ff312acbe4a400ada'],
  ['Lineage2Ver211', '32cc087ee2ac0bd41c2d3afe971cd9912ec9f750f48066408388f7eb779a22ff'],
  ['Lineage2Ver212', 'e870d07c7dc690b2eb59b175abe7e4069f4bcaef42ee5a6ccfd10f21cc69a747'],
] as const

for (const [container, hash] of longReferences) {
  test(`${container} matches a long independent reference across block/position boundaries`, async () => {
    const larger = Uint8Array.from({ length: 70037 }, (_, i) => (i < 70029 ? (i * 13 + 3) & 255 : 0))
    const encrypted = await encodeDatContainer(larger, container)
    assert.equal(createHash('sha256').update(encrypted).digest('hex'), hash)
    assert.deepEqual((await decodeDatContainer(encrypted)).payload, larger)
  })
}

test('classic codecs enforce the complete-container size limit', async () => {
  await assert.rejects(encodeDatContainer(new Uint8Array(MAX_BYTES - 47), 'Lineage2Ver111'), /32 MiB/)
  const tooLarge = new Uint8Array(MAX_BYTES + 1)
  tooLarge.set(Buffer.from('Lineage2Ver211', 'utf16le'))
  await assert.rejects(decodeDatContainer(tooLarge), /32 MiB/)
})
