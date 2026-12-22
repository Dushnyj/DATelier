import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createScrydeDocument,
  documentProfile,
  isStructuredDocument,
  isTextDocument,
  makeScrydeDocument,
  readDocument,
  type ExportSource,
} from '../src/documents.ts'
import { originalNames, profileForFilename } from '../src/profiles.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import { createStructuredRow } from '../src/structuredTable.ts'
import { blank } from '../src/model.ts'
import { decodeDatContainer } from '../src/datContainer.ts'

const t = (_ru: string, en: string) => en

// Every advertised name must have a usable new-document path even when none
// of the historical client DAT samples are available on a clean checkout.
for (const name of originalNames) {
  test(`${name}: create, save and reopen the Scryde schema without client data`, async () => {
    const profile = profileForFilename(name)
    assert.ok(profile)
    const doc = createScrydeDocument(name, profile)
    let source: ExportSource
    if (isStructuredDocument(doc)) {
      if (!doc.rows.length) {
        const schema = getStructuredProfile(doc.profile)
        const keys = schema.keyFields
          .map((key) => schema.fields.find((f) => f.key === key)!)
          .filter((f) => !f.virtual)
          .map((f) => (f.kind === 'ascf' || f.kind === 'unicode' ? 'test' : 1))
        doc.rows = [createStructuredRow(doc.profile, keys)]
      }
      source = { kind: 'structured', doc, rows: doc.rows }
    } else if (isTextDocument(doc)) {
      doc.rows = [{ id: 1, text: 'Example / Пример', mode: 'u', terminated: true }]
      source = { kind: 'text', doc, rows: doc.rows }
    } else {
      doc.rows = [{ ...blank(1), message: 'Example / Пример' }]
      source = { kind: 'systemmsg', doc, rows: doc.rows }
    }
    const bytes = await makeScrydeDocument(source, 'dat', t)
    const decoded = await decodeDatContainer(bytes, name)
    assert.equal(decoded.container, 'GamekitData413')
    assert.equal(decoded.crcProfile, doc.crcProfile)
    const reopened = await readDocument(new File([new Uint8Array(bytes)], name), t)
    assert.equal(documentProfile(reopened), profile)
    assert.deepEqual(reopened.rows, source.rows)
  })
}
