// Rebuild the public library exclusively from the recorded, developer-local
// regression corpus. Never discover arbitrary client files or alter the inputs.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, lstat, writeFile, realpath } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { originalNames } from '../src/profiles.ts'
import { datChecksum, datHeader, readDatChecksum } from '../src/datChecksum.ts'
import { readScrydeFixture } from '../tests/localFixture.ts'

const project = await realpath(fileURLToPath(new URL('../', import.meta.url)))
const target = join(project, 'public', 'originals')
const manifest = join(project, 'src', 'originals.json')
assert.equal(await realpath('.'), project, 'Run from the DATelier project root.')
const history = JSON.parse(await readFile(join(project, 'docs', 'library-source.json'), 'utf8'))
assert.deepEqual(history.map((record) => record.name.toLowerCase()).sort(), [...originalNames].sort())
const header = datHeader('GamekitData413')
const digest = (data) => createHash('sha256').update(data).digest('hex')

// Validate every input before creating or changing any public asset.
const restored = history.map((record) => {
  assert.match(record.name, /^[a-z0-9._-]+\.dat$/i)
  const data = readScrydeFixture(record.name)
  assert.equal(data.length, record.bytes, `Unexpected restored byte count: ${record.name}`)
  assert.deepEqual(new Uint8Array(data.subarray(0, header.length)), header)
  const crcProfile = record.crcHeader
  const actual = datChecksum(data.subarray(0, data.length - 20), datHeader(crcProfile))
  assert.equal(readDatChecksum(data), actual, `Unexpected CRC: ${record.name}`)
  return {
    data,
    entry: { name: record.name, bytes: data.length, sha256: digest(data), crcProfile },
  }
})
const json =
  JSON.stringify(
    restored.map(({ entry }) => entry),
    null,
    2,
  ) + '\n'
if (existsSync(manifest)) {
  const metadata = await lstat(manifest)
  assert.ok(metadata.isFile() && !metadata.isSymbolicLink(), 'Unsafe original manifest path.')
  assert.deepEqual(
    JSON.parse(await readFile(manifest, 'utf8')),
    JSON.parse(json),
    'Existing manifest differs.',
  )
}
assert.equal(await realpath(join(project, 'public')), join(project, 'public'), 'Unsafe public path.')
await mkdir(target, { recursive: false }).catch((error) => {
  if (error.code !== 'EEXIST') throw error
})
assert.equal(await realpath(target), target, 'Unsafe original library path.')
const expected = new Map(restored.map(({ entry, data }) => [entry.name, data]))
for (const item of await readdir(target, { withFileTypes: true })) {
  assert.ok(
    item.isFile() && !item.isSymbolicLink() && expected.has(item.name),
    'Unexpected library entry: ' + item.name,
  )
  assert.deepEqual(
    await readFile(join(target, item.name)),
    expected.get(item.name),
    'Existing original differs: ' + item.name,
  )
}
for (const { entry, data } of restored) {
  const path = join(target, entry.name)
  if (!existsSync(path)) await writeFile(path, data, { flag: 'wx' })
}
if (!existsSync(manifest)) await writeFile(manifest, json, { flag: 'wx' })
console.log(
  `Restored and verified ${restored.length} GamekitData413 originals (${restored.reduce((size, item) => size + item.entry.bytes, 0)} bytes).`,
)
