import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { hasLocalDatFixtures, privateFixtureDirectory } from './localFixture.ts'
import { originalNames } from '../src/profiles.ts'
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
