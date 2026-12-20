import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { soundCatalog, soundEntries, soundPreviewPath } from '../src/soundCatalog.ts'

test('all catalog entries refer to distinct, real bundled MP3 previews', async () => {
  assert.equal(soundCatalog.length, 520)
  assert.equal(new Set(soundCatalog.map((entry) => entry.id.toLowerCase())).size, 520)
  const paths = new Set(soundCatalog.map((entry) => entry.preview))
  assert.equal(paths.size, 520)
  const root = new URL('../public/sound-previews/', import.meta.url)
  const files = await readdir(root, { recursive: true, withFileTypes: true })
  assert.equal(files.filter((file) => file.isFile()).length, paths.size)
  for (const entry of soundCatalog) {
    assert.match(entry.preview, /^(InterfaceSound|ItemSound[23]?)\/[\w.-]+\.mp3$/)
    const bytes = await readFile(new URL(entry.preview, root))
    assert.ok(bytes.length > 100, entry.id)
    assert.ok(
      bytes.subarray(0, 3).toString('ascii') === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224),
      entry.id,
    )
  }
})

test('sound IDs are preserved and aliases resolve only known local previews', () => {
  assert.equal(soundPreviewPath('InterfaceSound.click_01'), 'InterfaceSound/click_01.mp3')
  assert.equal(soundPreviewPath('interfacesound.Click_01'), 'InterfaceSound/click_01.mp3')
  assert.equal(soundPreviewPath('InterfaceSound.click.01'), 'InterfaceSound/click_01.mp3')
  assert.equal(soundPreviewPath('InterfaceSound.not_found'), undefined)
  assert.equal(soundPreviewPath('https://example.com/sound.mp3'), undefined)
  const entries = soundEntries(
    'interfacesound.Click_01',
    ['UnknownSound', 'InterfaceSound.click_01'],
    ['Local'],
    false,
  )
  assert.equal(entries[0].id, '')
  assert.equal(
    entries.find((entry) => entry.id === 'interfacesound.Click_01')?.preview,
    'InterfaceSound/click_01.mp3',
  )
  assert.equal(entries.find((entry) => entry.id === 'interfacesound.Click_01')?.label, 'Click 01')
  assert.ok(entries.some((entry) => entry.id === 'UnknownSound' && !entry.preview))
  assert.ok(entries.some((entry) => entry.id === 'Local' && !entry.preview))
  assert.equal(new Set(entries.map((entry) => entry.id)).size, entries.length)
})

test('numeric sound layout does not offer incompatible named resource IDs', () => {
  const entries = soundEntries('7', ['12', 'invalid', '0', '4294967296'], ['23', 'Bell'], true)
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ['', '7', '12', '23'],
  )
  assert.ok(entries.every((entry) => !entry.preview))
})
