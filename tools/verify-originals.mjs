import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { crc32 } from 'node:zlib'
import { datChecksum, datHeader, readDatChecksum } from '../src/datChecksum.ts'
import { originalNames } from '../src/profiles.ts'

const manifest = JSON.parse(await readFile(new URL('../src/originals.json', import.meta.url), 'utf8'))
const history = JSON.parse(await readFile(new URL('../docs/library-source.json', import.meta.url), 'utf8'))
const byName = new Map(history.map((record) => [record.name, record]))
const digest = (data) => createHash('sha256').update(data).digest('hex')
assert.deepEqual(manifest.map((row) => row.name.toLowerCase()).sort(), [...originalNames].sort())
assert.equal(manifest.length, history.length, 'Original/source manifest mismatch.')
assert.equal(new Set(manifest.map((row) => row.name.toLowerCase())).size, manifest.length)
for (const entry of manifest) {
  assert.match(entry.name, /^[a-z0-9._-]+\.dat$/i)
  assert.match(entry.sha256, /^[0-9a-f]{64}$/)
  const source = byName.get(entry.name)
  assert.ok(source, 'Unknown provenance: ' + entry.name)
  assert.equal(entry.bytes, source.bytes)
  assert.ok(Number.isInteger(entry.bytes) && entry.bytes > 48 && entry.bytes <= 32 * 1024 * 1024)
  assert.ok(['GamekitData413', 'Lineage2Ver413'].includes(entry.crcProfile))
  assert.equal(entry.crcProfile, source.crcHeader)
}

// Only the deliberate root-level library is allowed to contain DAT files.
// This also rejects stale or accidentally published data anywhere in dist.
async function scan(dir, root) {
  const info = await lstat(dir)
  assert.ok(info.isDirectory() && !info.isSymbolicLink(), 'Unexpected public directory: ' + dir)
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (dir === root && entry.name === 'originals') continue
    if (entry.isSymbolicLink() || /\.dat$/i.test(entry.name) || /^originals$/i.test(entry.name))
      throw Error('Unlisted client data must not be published: ' + path)
    if (entry.isDirectory()) await scan(path, root)
  }
}

async function verify(root) {
  await scan(root, root)
  const dir = join(root, 'originals')
  const info = await lstat(dir)
  assert.ok(info.isDirectory() && !info.isSymbolicLink(), 'Unsafe originals directory: ' + dir)
  const entries = await readdir(dir, { withFileTypes: true })
  assert.ok(
    entries.every((entry) => entry.isFile() && !entry.isSymbolicLink()),
    'Unexpected library entry.',
  )
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    manifest.map((entry) => entry.name).sort(),
    'Original library must exactly match its manifest.',
  )
  let size = 0
  for (const entry of manifest) {
    const bytes = await readFile(join(dir, entry.name))
    const source = byName.get(entry.name)
    const end = bytes.length - 20
    assert.equal(bytes.length, entry.bytes, 'Original size mismatch: ' + entry.name)
    assert.equal(
      bytes.subarray(0, 28).toString('utf16le'),
      'GamekitData413',
      'Original header mismatch: ' + entry.name,
    )
    assert.equal((end - 28) % 128, 0, 'Invalid RSA stream length: ' + entry.name)
    assert.equal(digest(bytes), entry.sha256, 'Original SHA-256 mismatch: ' + entry.name)
    assert.equal(
      readDatChecksum(bytes),
      datChecksum(bytes.subarray(0, end), datHeader(entry.crcProfile)),
      'Original CRC mismatch: ' + entry.name,
    )
    if (source.tag === 'GamekitData413') {
      assert.equal(entry.sha256, source.sha256, 'Historical original has changed: ' + entry.name)
    } else {
      // The eight ordinary 413 sources differ only in envelope. Verify the
      // original normalized digest after restoring that envelope in memory.
      assert.equal(source.tag, 'Lineage2Ver413')
      const normalized = Buffer.from(bytes)
      normalized.set(Buffer.from('Lineage2Ver413', 'utf16le'))
      normalized.fill(0, end)
      normalized.writeUInt32LE(crc32(normalized.subarray(0, end)), end + 12)
      assert.equal(
        digest(normalized),
        source.normalizedSha256,
        'Source equivalent has changed: ' + entry.name,
      )
    }
    size += bytes.length
  }
  console.log(
    `Verified ${manifest.length} GamekitData413 originals (${size} bytes), no unlisted DATs: ${root}`,
  )
}

await verify(resolve('public'))
if (process.argv.includes('--dist')) await verify(resolve('dist'))
