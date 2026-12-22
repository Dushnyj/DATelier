import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const folder = 'public/originals'
const index: { name: string; bytes: number; tag: string; sha256: string }[] = JSON.parse(
  await readFile('src/catalog.json', 'utf8'),
)

test('catalog contains 70 Gamekit and 8 standard Lineage originals with unique case-insensitive names', () => {
  assert.equal(index.length, 78)
  assert.equal(index.filter((row) => row.tag === 'GamekitData413').length, 70)
  assert.deepEqual(
    index
      .filter((row) => row.tag === 'Lineage2Ver413')
      .map((row) => row.name)
      .sort(),
    [
      'additionaleffect.dat',
      'armorgrp.dat',
      'Npcgrp.dat',
      'questname-e.dat',
      'questname-ru.dat',
      'weapongrp.dat',
      'ZoneName-e.dat',
      'zonename-ru.dat',
    ].sort(),
  )
  assert.equal(new Set(index.map((r) => r.name.toLowerCase())).size, index.length)
  for (const entry of index) {
    assert.match(entry.name, /^[a-z0-9._-]+\.dat$/i)
    assert.ok(['GamekitData413', 'Lineage2Ver413'].includes(entry.tag))
    assert.match(entry.sha256, /^[0-9a-f]{64}$/)
    assert.ok(entry.bytes > 28)
  }
  for (const name of ['systemmsg-ru.dat', 'systemmsg-e.dat', 'skillgrp.dat'])
    assert.ok(index.some((row) => row.name === name))
})
test('flat local library exactly matches index', { skip: !existsSync(folder) }, async () => {
  assert.deepEqual((await readdir(folder)).sort(), index.map((r) => r.name).sort())
  for (const entry of index) {
    const bytes = await readFile(join(folder, entry.name))
    assert.equal(bytes.length, entry.bytes)
    assert.equal(bytes.subarray(0, 28).toString('utf16le'), entry.tag)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256)
  }
})
