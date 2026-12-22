import assert from 'node:assert/strict'
import test from 'node:test'
import { cp, mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const script = fileURLToPath(new URL('../tools/verify-originals.mjs', import.meta.url))
const library = fileURLToPath(new URL('../public/originals/', import.meta.url))

test('publication guard accepts exactly the approved originals, rejects missing, tampered, or additional DATs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'datelier-publish-test-'))
  try {
    await mkdir(join(root, 'public'))
    await mkdir(join(root, 'dist'))
    for (const dir of ['public', 'dist'])
      await cp(library, join(root, dir, 'originals'), { recursive: true })
    const check = () => spawnSync(process.execPath, [script, '--dist'], { cwd: root, encoding: 'utf8' })
    const success = check()
    assert.equal(success.status, 0, success.stderr)

    const original = join(root, 'public', 'originals', 'systemmsg-e.dat')
    const bytes = await readFile(original)
    await rm(original)
    assert.equal(check().status, 1, 'Missing approved file')
    await writeFile(original, bytes)
    const altered = Buffer.from(bytes)
    altered[32] ^= 0xff
    await writeFile(original, altered)
    assert.equal(check().status, 1, 'Same size, altered bytes')
    await writeFile(original, bytes)

    const publicFile = join(root, 'public', 'sample.DAT')
    await writeFile(publicFile, new Uint8Array([0]))
    assert.equal(check().status, 1, 'Unlisted uppercase DAT')
    await rm(publicFile)
    const distFile = join(root, 'dist', 'originals', 'sample.dat')
    await writeFile(distFile, new Uint8Array([0]))
    assert.equal(check().status, 1, 'Unlisted DAT inside the published library')
    await rm(distFile)
    await mkdir(join(root, 'dist', 'nested'))
    const nested = join(root, 'dist', 'nested', 'example.dat')
    await writeFile(nested, new Uint8Array([0]))
    assert.equal(check().status, 1, 'Unlisted nested DAT')
    await rm(nested)
    assert.equal(check().status, 0, 'Restored exact library')
  } finally {
    // This directory is a fresh mkdtemp result; remove only test-owned files.
    await rm(root, { recursive: true, force: true })
  }
})
