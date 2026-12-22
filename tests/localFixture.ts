import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { crc32 } from 'node:zlib'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export const privateFixtureDirectory = 'fixtures/local/scryde-high-five'
type SourceRecord = {
  name: string
  tag: string
  sha256: string
  tail: string
  normalizedSha256: string
}
const history: SourceRecord[] = JSON.parse(readFileSync('docs/library-source.json', 'utf8'))
const records = new Map(history.map((row) => [row.name.toLowerCase(), row]))
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

export function privateFixturePath(name: string): string {
  const base = basename(name)
  return join(privateFixtureDirectory, records.get(base.toLowerCase())?.name ?? base)
}

export const hasLocalDatFixtures =
  process.env.DATELIER_SKIP_LOCAL_FIXTURES !== '1' &&
  history.every((row) => existsSync(privateFixturePath(row.name)))

/** The normalized fixture corpus is supplied locally. Reconstruct the public
 * Gamekit library: retain the 70 historical Gamekit envelopes exactly and,
 * for the eight ordinary 413 samples, wrap the same validated RSA stream. */
export function readScrydeFixture(name: string): Buffer {
  const source = records.get(basename(name).toLowerCase())
  assert.ok(source, 'Unknown fixture: ' + name)
  const bytes = readFileSync(privateFixturePath(source.name))
  assert.equal(digest(bytes), source.normalizedSha256)
  bytes.set(Buffer.from('GamekitData413', 'utf16le'))
  if (source.tag === 'GamekitData413') {
    bytes.set(Buffer.from(source.tail, 'hex'), bytes.length - 20)
    assert.equal(digest(bytes), source.sha256, 'Reconstructed fixture must match the source SHA-256')
  } else {
    assert.equal(source.tag, 'Lineage2Ver413')
    const end = bytes.length - 20
    bytes.fill(0, end)
    bytes.writeUInt32LE(crc32(bytes.subarray(0, end)), end + 12)
  }
  return bytes
}
