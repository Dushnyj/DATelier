import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { datHeader, writeDatChecksum } from '../src/datChecksum.ts'

type Checksum = {
  name: string
  bytes: number
  tag: string
  sha256: string
  crcHeader: string
  normalizedSha256: string
  payloadSha256: string
  payloadBytes: number
}

export const checksums: readonly Checksum[] = JSON.parse(
  readFileSync(new URL('../tools/library-checksums.json', import.meta.url), 'utf8'),
)

const byName = new Map(checksums.map((record) => [record.name.toLowerCase(), record]))

export function readOriginal(name: string): Buffer {
  const entry = byName.get(name.toLowerCase())
  if (!entry) throw Error('Unknown published original: ' + name)
  return readFileSync(join('public/originals', entry.name))
}

/** Reuse the published file's body for the standard 413 round-trip tests.
 * The reference digests are independent of this in-memory conversion. */
export function readNormalizedOriginal(name: string): Buffer {
  const bytes = readOriginal(name)
  bytes.set(datHeader('Lineage2Ver413'))
  writeDatChecksum(bytes)
  return bytes
}
