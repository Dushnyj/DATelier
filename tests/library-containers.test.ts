import { hasLocalDatFixtures } from './localFixture.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { crc32 } from 'node:zlib'
import { DAT_CONTAINERS, decodeDatContainer } from '../src/datContainer.ts'
import {
  isStructuredDocument,
  isTextDocument,
  makeDocument,
  parseDocument,
  type ExportSource,
} from '../src/documents.ts'

const fixtureTest = hasLocalDatFixtures ? test : test.skip

const t = (_ru: string, en: string) => en
const history: { name: string; payloadSha256: string; payloadBytes: number; normalizedSha256: string }[] =
  JSON.parse(await readFile('docs/library-source.json', 'utf8'))
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
assert.equal(history.length, 78)

// Every full original, not just small synthetic rows: validate the migrated
// payload, the real schema's serialization and each of the seven DAT envelopes.
for (const record of history) {
  fixtureTest(
    `${record.name}: normalized source and all seven output containers preserve the complete table`,
    async () => {
      const bytes = await readFile('fixtures/local/scryde-high-five/' + record.name)
      assert.equal(digest(bytes), record.normalizedSha256)
      const decoded = await decodeDatContainer(bytes, record.name)
      assert.equal(decoded.container, 'Lineage2Ver413')
      assert.equal(decoded.payload.length, record.payloadBytes)
      assert.equal(digest(decoded.payload), record.payloadSha256)
      const doc = await parseDocument(record.name, bytes, t)
      const source: ExportSource = isStructuredDocument(doc)
        ? { kind: 'structured', doc, rows: doc.rows }
        : isTextDocument(doc)
          ? { kind: 'text', doc, rows: doc.rows }
          : { kind: 'systemmsg', doc, rows: doc.rows }

      const plain = await makeDocument(source, 'dat', t, undefined, { filename: record.name })
      assert.equal(digest(plain), record.payloadSha256)
      for (const container of DAT_CONTAINERS) {
        const output = Buffer.from(
          await makeDocument(source, 'dat', t, undefined, { container, filename: record.name }),
        )
        assert.equal(output.subarray(0, 28).toString('utf16le'), container)
        assert.equal(output.readUInt32LE(output.length - 8), crc32(output.subarray(0, -20)))
        const reopened = await decodeDatContainer(output, record.name)
        assert.equal(reopened.container, container)
        assert.equal(digest(reopened.payload), record.payloadSha256, container)
        if (container === 'Lineage2Ver413') assert.deepEqual(output, bytes)
      }
    },
  )
}
