import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { hasLocalDatFixtures, privateFixtureDirectory } from './localFixture.ts'
import { originalNames } from '../src/profiles.ts'
import { originalFiles, originalFile, originalProfileForBytes, preferredFilename } from '../src/catalog.ts'
import {
  documentProfile,
  isStructuredDocument,
  isTextDocument,
  makeScrydeDocument,
  readDocument,
  type ExportSource,
} from '../src/documents.ts'
import { join } from 'node:path'

const folder = privateFixtureDirectory
const index: { name: string; bytes: number; tag: string; sha256: string }[] = JSON.parse(
  await readFile('tests/fixtures/library-catalog.json', 'utf8'),
)

test('private fixture metadata covers 78 supported filenames with unique case-insensitive names', () => {
  assert.equal(index.length, 78)
  assert.deepEqual(index.map((row) => row.name.toLowerCase()).sort(), [...originalNames].sort())
  assert.equal(new Set(index.map((r) => r.name.toLowerCase())).size, index.length)
  for (const entry of index) {
    assert.match(entry.name, /^[a-z0-9._-]+\.dat$/i)
    assert.equal(entry.tag, 'Lineage2Ver413')
    assert.match(entry.sha256, /^[0-9a-f]{64}$/)
    assert.ok(entry.bytes > 28)
  }
  for (const name of ['systemmsg-ru.dat', 'systemmsg-e.dat', 'skillgrp.dat'])
    assert.ok(index.some((row) => row.name === name))
})
test(
  'optional private regression corpus exactly matches its recorded hashes',
  { skip: !hasLocalDatFixtures },
  async () => {
    assert.deepEqual((await readdir(folder)).sort(), index.map((r) => r.name).sort())
    for (const entry of index) {
      const bytes = await readFile(join(folder, entry.name))
      assert.equal(bytes.length, entry.bytes)
      assert.equal(bytes.subarray(0, 28).toString('utf16le'), entry.tag)
      assert.equal(bytes.readUInt32LE(bytes.length - 8), crc32(bytes.subarray(0, -20)))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256)
    }
  },
)

const t = (_ru: string, en: string) => en
const history: {
  name: string
  tag: string
  payloadSha256: string
  payloadBytes: number
  sha256: string
}[] = JSON.parse(await readFile('docs/library-source.json', 'utf8'))
const historyByName = new Map(history.map((record) => [record.name, record]))
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

test('published originals match the supported registry and all canonical names exactly', async () => {
  assert.equal(originalFiles.length, 78)
  assert.deepEqual(
    originalFiles.map((entry) => entry.name).sort(),
    (await readdir('public/originals')).sort(),
  )
  assert.deepEqual(originalFiles.map((entry) => entry.name.toLowerCase()).sort(), [...originalNames].sort())
  assert.equal(preferredFilename('eula', 'example-e.dat'), 'EULA-e.dat')
  assert.equal(preferredFilename('zonename', 'example-e.dat'), 'ZoneName-e.dat')
})

test('original loading is explicit, case-insensitive, checks size and hash, and returns a canonical named File', async (context) => {
  const entry = originalFiles.find((item) => item.name === 'EULA-e.dat')!
  const expected = await readFile(join('public/originals', entry.name))
  let body = new Uint8Array(expected)
  let status = 200
  const requested: string[] = []
  context.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    requested.push(String(url))
    return new Response(body, { status })
  })
  assert.equal(await originalProfileForBytes(expected), entry.profile)
  assert.equal(requested.length, 0, 'Matching fingerprints must never request the library')
  await assert.rejects(originalFile('../EULA-e.dat', t), /Unknown DAT original/)
  assert.equal(requested.length, 0)
  const result = await originalFile('eula-e.dat', t)
  assert.equal(result.name, entry.name)
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), expected)
  assert.deepEqual(requested, ['./originals/EULA-e.dat'])
  body = body.slice(0, -1)
  await assert.rejects(originalFile(entry.name, t), /checksum/)
  body = new Uint8Array(expected)
  body[32] ^= 0xff
  assert.equal(
    await originalProfileForBytes(body),
    undefined,
    'A size match alone must not identify a schema',
  )
  await assert.rejects(originalFile(entry.name, t), /checksum/)
  status = 404
  await assert.rejects(originalFile(entry.name, t), /Could not load original/)
})

// Always exercise the actual published library, even on a clean checkout
// with no normalized, developer-local regression corpus. Verify the parsed
// table against the previously measured raw payload hash and unchanged bytes.
for (const entry of originalFiles) {
  test(`${entry.name}: public original envelope, fingerprint, full schema, and unchanged download`, async () => {
    const sourceRecord = historyByName.get(entry.name)!
    const bytes = await readFile(join('public/originals', entry.name))
    assert.equal(bytes.length, entry.bytes)
    assert.equal(digest(bytes), entry.sha256)
    assert.equal(bytes.subarray(0, 28).toString('utf16le'), 'GamekitData413')
    if (sourceRecord.tag === 'GamekitData413') assert.equal(entry.sha256, sourceRecord.sha256)
    assert.equal(await originalProfileForBytes(bytes), entry.profile)
    const doc = await readDocument(new File([new Uint8Array(bytes)], entry.name), t)
    assert.equal(doc.name, entry.name)
    assert.equal(doc.container, 'GamekitData413')
    assert.equal(doc.crcProfile, entry.crcProfile)
    assert.equal(documentProfile(doc), entry.profile)
    const source: ExportSource = isStructuredDocument(doc)
      ? { kind: 'structured', doc, rows: doc.rows }
      : isTextDocument(doc)
        ? { kind: 'text', doc, rows: doc.rows }
        : { kind: 'systemmsg', doc, rows: doc.rows }
    const plain = await makeScrydeDocument(source, 'dat', t, undefined, {
      filename: entry.name,
      plain: true,
    })
    assert.equal(plain.byteLength, sourceRecord.payloadBytes)
    assert.equal(digest(plain), sourceRecord.payloadSha256)
    assert.deepEqual(Buffer.from(await makeScrydeDocument(source, 'dat', t)), bytes)
  })
}
