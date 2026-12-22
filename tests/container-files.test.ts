import { hasLocalDatFixtures } from './localFixture.ts'
import { readLegacyGamekitFixture } from './legacyGamekitFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { makeFile, parseFile } from '../src/files.ts'
import { blank } from '../src/model.ts'
import { decodeGamekit413, encodeGamekit413 } from '../src/gamekit413.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
test('container is detected by bytes; edited DAT stays encrypted even with a different filename', async () => {
  const rows = [{ ...blank(42), message: 'Test $s1', messageMode: 'a' as const }]
  const doc = { name: 'synthetic.dat', layout: 'Interlude' as const, format: 'dat' as const, rows }
  const payload = await makeFile(doc, rows, 'dat', t)
  const original = await encodeGamekit413(payload)
  const imported = await parseFile('renamed.dat', original, t)
  assert.equal(imported.container, 'GamekitData413')
  assert.deepEqual(imported.rows, rows)

  const edited = [{ ...rows[0], message: 'Changed $s1' }]
  const saved = await makeFile(imported, edited, 'dat', t)
  assert.deepEqual(await decodeGamekit413(saved), await makeFile(doc, edited, 'dat', t))
  const plain = await parseFile('plain.dat', payload, t)
  assert.equal(plain.container, undefined)
  assert.deepEqual(await makeFile(plain, edited, 'dat', t), await makeFile(doc, edited, 'dat', t))
})

for (const name of ['systemmsg-e.dat', 'systemmsg-ru.dat']) {
  const path = new URL('../fixtures/local/scryde-high-five/' + name, import.meta.url)
  fixtureTest(
    name + ': opens original, preserves container and round-trips edits',
    { skip: !existsSync(path) },
    async () => {
      const source = new Uint8Array(readLegacyGamekitFixture(path))
      const doc = await parseFile(name, source, t)
      assert.equal(doc.container, 'GamekitData413')
      assert.equal(doc.layout, 'Interlude')
      assert.equal(doc.format, 'dat')
      assert.ok(doc.rows.length > 3000)
      assert.deepEqual(await makeFile(doc, doc.rows, 'dat', t), source)

      const rows = doc.rows.map((r, i) =>
        i === 0 ? { ...r, message: 'DATelier $s1 — проверка', messageMode: 'u' as const } : r,
      )
      const edited = await makeFile(doc, rows, 'dat', t)
      assert.equal(new TextDecoder('utf-16le').decode(edited.subarray(0, 28)), 'GamekitData413')
      assert.notDeepEqual(edited, source)
      const reopened = await parseFile('renamed-edited.dat', edited, t)
      assert.deepEqual(reopened.rows, rows)
      assert.equal(reopened.container, 'GamekitData413')

      const project = await parseFile('project.json', await makeFile(doc, rows, 'json', t), t)
      assert.equal(project.container, 'GamekitData413')
      assert.deepEqual(project.rows, rows)
      const recovered = await parseFile('restored.dat', await makeFile(project, project.rows, 'dat', t), t)
      assert.deepEqual(recovered.rows, rows)
      assert.equal(recovered.container, 'GamekitData413')
    },
  )
}
