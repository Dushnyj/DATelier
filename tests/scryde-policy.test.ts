import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DAT_CONTAINERS, decodeDatContainer, detectDatContainer } from '../src/datContainer.ts'
import {
  createDocument,
  createScrydeDocument,
  documentProfile,
  isStructuredDocument,
  isTextDocument,
  makeDocument,
  makeScrydeDocument,
  parseDocument,
  readDocument,
  type EditableDocument,
  type ExportSource,
} from '../src/documents.ts'
import { blank } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'
import { profileForFilename } from '../src/profiles.ts'
import { createStructuredRow } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const local = (name: string, data: Uint8Array) => new File([new Uint8Array(data)], name)
const asSource = (doc: EditableDocument): ExportSource =>
  isStructuredDocument(doc)
    ? { kind: 'structured', doc, rows: doc.rows }
    : isTextDocument(doc)
      ? { kind: 'text', doc, rows: doc.rows }
      : { kind: 'systemmsg', doc, rows: doc.rows }

function sampleDocuments() {
  const system = createDocument('systemmsg-ru.dat', 'systemmsg')
  assert.ok(!isTextDocument(system) && !isStructuredDocument(system))
  system.rows = [{ ...blank(7), message: 'Текст $s1', position: 3, duration: 5 }]
  const text = createDocument('classinfo-e.dat', 'classinfo')
  assert.ok(isTextDocument(text))
  text.rows = [{ id: 8, text: 'Name', mode: 'a', terminated: true }]
  const structured = createDocument('npcname-ru.dat', 'npcname')
  assert.ok(isStructuredDocument(structured))
  structured.rows = [createStructuredRow('npcname', [9])]
  return [system, text, structured]
}

test('local Scryde import rejects other encrypted containers, even when valid', async () => {
  const source = asSource(sampleDocuments()[0])
  for (const container of DAT_CONTAINERS.filter((c) => c !== 'GamekitData413')) {
    const bytes = await makeDocument(source, 'dat', t, undefined, { container, filename: source.doc.name })
    const file = local(source.doc.name, bytes)
    // Universal codec remains independently usable for future profiles.
    assert.deepEqual((await parseDocument(file.name, bytes, t)).rows, source.rows)
    await assert.rejects(readDocument(file, t), /GamekitData413/)
  }
  for (const tag of ['Lineage2Ver999', 'GamekitData999']) {
    const bytes = Buffer.concat([Buffer.from(tag, 'utf16le'), Buffer.alloc(20)])
    await assert.rejects(readDocument(local(source.doc.name, bytes), t), /GamekitData413/)
  }
})

test('local import of decoded SystemMsg from another layout is rejected', async () => {
  const doc = {
    name: 'systemmsg-ru.dat',
    layout: 'TheSourceOfFlame' as const,
    format: 'dat' as const,
    rows: [{ ...blank(5), message: 'Extended', screenParam: 'test', unk2: 100 }],
  }
  const json = await makeDocument({ kind: 'systemmsg', doc, rows: doc.rows }, 'json', t)
  const plain = writePlain(doc.rows, doc.layout)
  for (const [name, data] of [
    ['systemmsg-ru.json', json],
    [doc.name, plain],
  ] as const) {
    assert.deepEqual((await parseDocument(name, data, t)).rows, doc.rows)
    await assert.rejects(readDocument(local(name, data), t), /High Five/)
  }
})

test('new Gamekit files for schemas verified only in standard 413 use canonical CRC', async () => {
  for (const name of [
    'questname-ru.dat',
    'zonename-e.dat',
    'additionaleffect.dat',
    'armorgrp.dat',
    'weapongrp.dat',
    'npcgrp.dat',
  ]) {
    const profile = profileForFilename(name)
    assert.ok(profile)
    const doc = createScrydeDocument(name, profile)
    assert.equal(doc.crcProfile, 'GamekitData413')
    const saved = await makeScrydeDocument(asSource(doc), 'dat', t)
    assert.equal((await decodeDatContainer(saved)).crcProfile, 'GamekitData413')
    assert.deepEqual((await readDocument(local(doc.name, saved), t)).rows, doc.rows)
  }
})

test('all supported filenames use their recorded Scryde checksum defaults', () => {
  // Metadata only: the source DAT corpus need not be present for this test.
  const records = JSON.parse(readFileSync('docs/library-source.json', 'utf8')) as {
    name: string
    crcHeader: string
  }[]
  assert.equal(records.length, 78)
  for (const { name, crcHeader } of records) {
    const profile = profileForFilename(name)
    assert.ok(profile, name)
    assert.equal(createScrydeDocument(name, profile).crcProfile, crcHeader, name)
  }
})

for (const doc of sampleDocuments()) {
  const source = asSource(doc)
  const expectedCrc = source.kind === 'text' ? 'Lineage2Ver413' : 'GamekitData413'
  test(`${source.kind}: decoded projects of the same schema use Scryde metadata`, async () => {
    for (const format of ['json', 'txt'] as const) {
      const bytes = await makeDocument(source, format, t)
      const restored = await readDocument(local(doc.name.replace(/\.dat$/, '.' + format), bytes), t)
      assert.equal(restored.container, 'GamekitData413')
      assert.equal(restored.crcProfile, expectedCrc)
      assert.deepEqual(restored.rows, doc.rows)
      const saved = await makeScrydeDocument(asSource(restored), 'dat', t)
      const decoded = await decodeDatContainer(saved)
      assert.equal(decoded.container, 'GamekitData413')
      assert.equal(decoded.crcProfile, expectedCrc)
      assert.deepEqual((await readDocument(local(doc.name, saved), t)).rows, doc.rows)
    }
  })

  test(`${source.kind}: new Scryde document uses its schema checksum convention`, async () => {
    const fresh = createScrydeDocument(doc.name, documentProfile(doc))
    assert.equal(fresh.container, 'GamekitData413')
    assert.equal(fresh.crcProfile, expectedCrc)
    const saved = await makeScrydeDocument(asSource(fresh), 'dat', t)
    assert.equal((await decodeDatContainer(saved)).crcProfile, expectedCrc)
    assert.deepEqual((await readDocument(local(fresh.name, saved), t)).rows, fresh.rows)
  })

  test(`${source.kind}: plain import exports Gamekit by default and plain only explicitly`, async () => {
    const bytes = await makeDocument(source, 'dat', t, undefined, { filename: doc.name })
    const opened = await readDocument(local(doc.name, bytes), t)
    assert.equal(opened.container, undefined)
    assert.deepEqual(opened.original, bytes)
    const encrypted = await makeScrydeDocument(asSource(opened), 'dat', t)
    const decoded = await decodeDatContainer(encrypted)
    assert.equal(decoded.container, 'GamekitData413')
    assert.equal(decoded.crcProfile, expectedCrc)
    assert.deepEqual(decoded.payload, bytes)
    const plain = await makeScrydeDocument(asSource(opened), 'dat', t, undefined, {
      filename: doc.name,
      plain: true,
    })
    assert.equal(detectDatContainer(plain), undefined)
    assert.deepEqual(plain, bytes)
  })

  test(`${source.kind}: actual Gamekit checksum is preserved (including the legacy convention)`, async () => {
    for (const crcProfile of ['GamekitData413', 'Lineage2Ver413'] as const) {
      const physical = await makeDocument(source, 'dat', t, undefined, {
        filename: doc.name,
        container: 'GamekitData413',
        crcProfile,
      })
      const opened = await readDocument(local(doc.name, physical), t)
      const imported = asSource(opened)
      assert.equal(opened.crcProfile, crcProfile)
      assert.deepEqual(await makeScrydeDocument(imported, 'dat', t), physical)
      // Reconstruct rather than hitting the unchanged-array shortcut.
      if (imported.kind === 'systemmsg')
        imported.rows = imported.rows.map((r) => ({ ...r, message: 'Edited' }))
      else if (imported.kind === 'text')
        imported.rows = imported.rows.map((r) => ({ ...r, text: 'Edited' }))
      else imported.rows = imported.rows.slice()
      const edited = await makeScrydeDocument(imported, 'dat', t)
      assert.equal((await decodeDatContainer(edited)).crcProfile, crcProfile)
      assert.deepEqual((await readDocument(local(doc.name, edited), t)).rows, imported.rows)
      for (const format of ['json', 'txt'] as const) {
        const project = await makeScrydeDocument(imported, format, t)
        const restored = await readDocument(local(doc.name.replace(/\.dat$/, '.' + format), project), t)
        assert.equal(restored.container, 'GamekitData413')
        assert.equal(restored.crcProfile, crcProfile)
      }
    }
  })
}
