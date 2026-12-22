import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const script = fileURLToPath(new URL('../tools/verify-no-client-data.mjs', import.meta.url))

test('publication guard fails on DAT assets in public or dist, including case variants and old library directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'datelier-publish-test-'))
  try {
    await mkdir(join(root, 'public'))
    await mkdir(join(root, 'dist'))
    const check = () => spawnSync(process.execPath, [script, '--dist'], { cwd: root, encoding: 'utf8' })
    assert.equal(check().status, 0)
    const publicFile = join(root, 'public', 'sample.DAT')
    await writeFile(publicFile, new Uint8Array([0]))
    assert.equal(check().status, 1)
    await rm(publicFile)
    const distFile = join(root, 'dist', 'sample.dat')
    await writeFile(distFile, new Uint8Array([0]))
    assert.equal(check().status, 1)
    await rm(distFile)
    await mkdir(join(root, 'dist', 'originals'))
    assert.equal(check().status, 1)
  } finally {
    // This directory is a fresh mkdtemp result; remove only test-owned files.
    await rm(root, { recursive: true, force: true })
  }
})
