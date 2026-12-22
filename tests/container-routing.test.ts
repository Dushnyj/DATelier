import test from 'node:test'
import assert from 'node:assert/strict'
import { DAT_CONTAINERS, decodeDatContainer, detectDatContainer } from '../src/datContainer.ts'
import {
  createDocument,
  documentProfile,
  isStructuredDocument,
  isTextDocument,
  makeDocument,
  parseDocument,
  ProfileRequiredError,
  type EditableDocument,
  type ExportSource,
} from '../src/documents.ts'
import { blank, type Row } from '../src/model.ts'
import { createStructuredRow } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const asSource = (doc: EditableDocument): ExportSource =>
  isStructuredDocument(doc)
    ? { kind: 'structured', doc, rows: doc.rows }
    : isTextDocument(doc)
      ? { kind: 'text', doc, rows: doc.rows }
      : { kind: 'systemmsg', doc, rows: doc.rows }

function fixtures(): ExportSource[] {
  const system = createDocument('systemmsg-ru.dat', 'systemmsg')
  assert.ok(!isTextDocument(system) && !isStructuredDocument(system))
  system.rows = [{ ...blank(7), message: 'Юникод $s1', position: 3, duration: 5 }]
  const text = createDocument('sysstring-ru.dat', 'sysstring')
  assert.ok(isTextDocument(text))
  text.rows = [{ id: 8, text: 'Текст $s2', mode: 'u', terminated: true }]
  const structured = createDocument('npcname-ru.dat', 'npcname')
  assert.ok(isStructuredDocument(structured))
  const npc = createStructuredRow('npcname', [9])
  npc.values.name = { text: 'НПС', mode: 'u', terminated: true }
  structured.rows = [npc]
  return [asSource(system), asSource(text), asSource(structured)]
}

for (const source of fixtures()) {
  test(`${source.kind}: every DAT protocol, project metadata and explicit plain output use one route`, async () => {
    assert.equal(source.doc.container, 'Lineage2Ver413')
    assert.equal(source.doc.crcProfile, undefined)
    const filename = source.doc.name
    const implicit = await makeDocument(source, 'dat', t)
    assert.equal(detectDatContainer(implicit), 'Lineage2Ver413')
    const plain = await makeDocument(source, 'dat', t, undefined, { filename })
    assert.equal(detectDatContainer(plain), undefined)

    for (const container of [...DAT_CONTAINERS, undefined]) {
      const options = { container, filename }
      const bytes = await makeDocument(source, 'dat', t, undefined, options)
      assert.equal(detectDatContainer(bytes), container)
      if (container) assert.deepEqual((await decodeDatContainer(bytes, filename)).payload, plain)
      else assert.deepEqual(bytes, plain)

      const opened = await parseDocument(filename, bytes, t)
      assert.equal(opened.container, container)
      assert.equal(opened.crcProfile, container === 'GamekitData413' ? 'GamekitData413' : undefined)
      assert.equal(documentProfile(opened), documentProfile(source.doc))
      assert.deepEqual(opened.rows, source.rows)
      // Unedited original passes through only for the same selected physical format.
      assert.deepEqual(await makeDocument(asSource(opened), 'dat', t, undefined, options), bytes)
      assert.deepEqual(await makeDocument(asSource(opened), 'dat', t, undefined, { filename }), plain)

      // Project metadata must win over the suggested output filename. The filename
      // option is specific to DAT export and is not a request to change project state.
      for (const projectFormat of ['json', 'txt'] as const) {
        const project = await makeDocument(asSource(opened), projectFormat, t, undefined, { filename })
        const restored = await parseDocument('renamed.' + projectFormat, project, t)
        assert.equal(restored.container, container)
        assert.equal(restored.crcProfile, opened.crcProfile)
        assert.equal(documentProfile(restored), documentProfile(opened))
        assert.deepEqual(restored.rows, source.rows)
        const output = await makeDocument(asSource(restored), 'dat', t)
        if (container) assert.deepEqual((await decodeDatContainer(output, 'renamed.dat')).payload, plain)
        else assert.deepEqual(output, plain)
      }
    }
    // Exporting into a different format must never mutate the source document.
    assert.equal(source.doc.container, 'Lineage2Ver413')
  })

  test(`${source.kind}: protocol 121 regenerates encoding for the actual renamed export`, async () => {
    const sourceName = source.doc.name
    const targetName = sourceName.replace(/\.dat$/, '-copy.dat')
    const original = await makeDocument(source, 'dat', t, undefined, {
      container: 'Lineage2Ver121',
      filename: sourceName,
    })
    const opened = await parseDocument(sourceName, original, t)
    assert.equal(opened.sourceFilename, sourceName)
    const renamed = await makeDocument(asSource(opened), 'dat', t, undefined, {
      container: 'Lineage2Ver121',
      filename: targetName,
    })
    assert.notDeepEqual(renamed, original)
    assert.deepEqual((await parseDocument(targetName, renamed, t)).rows, source.rows)
    const actualPayload = await decodeDatContainer(renamed, targetName)
    assert.deepEqual(actualPayload.payload, (await decodeDatContainer(original, sourceName)).payload)
    // A changed visible document name does not override the actual input basename.
    const renamedDoc = { ...opened, name: targetName }
    assert.deepEqual(await makeDocument(asSource(renamedDoc), 'dat', t), renamed)
    // Protocol 121 folds ASCII case, so a case-only rename retains the same key.
    assert.deepEqual(
      await makeDocument(asSource(opened), 'dat', t, undefined, {
        container: 'Lineage2Ver121',
        filename: sourceName.toUpperCase(),
      }),
      original,
    )
  })
}

test('historical CRC convention is retained for existing Gamekit, new conversions use physical header CRC', async () => {
  const source = fixtures()[0]
  source.doc.container = 'GamekitData413'
  source.doc.crcProfile = 'Lineage2Ver413'
  const gamekit = await makeDocument(source, 'dat', t)
  const opened = await parseDocument(source.doc.name, gamekit, t)
  assert.equal(opened.crcProfile, 'Lineage2Ver413')
  const edited = asSource(opened)
  assert.equal(edited.kind, 'systemmsg')
  if (edited.kind !== 'systemmsg') throw Error('Expected SystemMsg')
  edited.rows = [{ ...edited.rows[0], message: 'Изменено' }]
  const preserved = await makeDocument(edited, 'dat', t, undefined, {
    container: 'GamekitData413',
    filename: source.doc.name,
  })
  assert.equal((await decodeDatContainer(preserved)).crcProfile, 'Lineage2Ver413')
  const standard = await makeDocument(edited, 'dat', t, undefined, {
    container: 'Lineage2Ver413',
    filename: source.doc.name,
  })
  const standardDoc = await parseDocument(source.doc.name, standard, t)
  assert.equal(standardDoc.crcProfile, undefined)
  const converted = await makeDocument(asSource(standardDoc), 'dat', t, undefined, {
    container: 'GamekitData413',
    filename: source.doc.name,
  })
  assert.equal((await decodeDatContainer(converted)).crcProfile, 'GamekitData413')
  assert.deepEqual((await parseDocument(source.doc.name, converted, t)).rows, edited.rows)
})

test('legacy metadata-free text TSV remains readable and defaults to standard 413', async () => {
  const bytes = new TextEncoder().encode('id\tname\n1\ta,Test\\0\n')
  const opened = await parseDocument('sysstring-ru.txt', bytes, t)
  assert.ok(isTextDocument(opened))
  assert.equal(opened.container, 'Lineage2Ver413')
  assert.equal(opened.crcProfile, undefined)
  await assert.rejects(parseDocument('rename.tsv', bytes, t), ProfileRequiredError)
  const encoded = await makeDocument(asSource(opened), 'dat', t)
  assert.deepEqual((await parseDocument('sysstring-ru.dat', encoded, t)).rows, opened.rows)
})

test('explicit target obeys Gamekit SystemMsg layout restriction', async () => {
  const source = fixtures()[0]
  assert.equal(source.kind, 'systemmsg')
  if (source.kind !== 'systemmsg') throw Error('Expected SystemMsg')
  source.doc.layout = 'TheSourceOfFlame'
  source.rows = [{ ...blank(3), screenParam: 'test', unk2: 100 }] as Row[]
  await assert.rejects(
    makeDocument(source, 'dat', t, undefined, { container: 'GamekitData413', filename: source.doc.name }),
    /GamekitData413/,
  )
})

test('unsupported ordinary-family protocols are rejected rather than tried as plain record tables', async () => {
  for (const source of fixtures()) {
    for (const tag of ['Lineage2Ver999', 'GamekitData999']) {
      const bytes = Buffer.concat([Buffer.from(tag, 'utf16le'), Buffer.alloc(20)])
      await assert.rejects(
        parseDocument(source.doc.name, bytes, t),
        new RegExp('Unsupported DAT container: ' + tag),
      )
    }
  }
})
