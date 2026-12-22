import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  documentProfile,
  isTextDocument,
  makeScrydeDocument,
  ProfileRequiredError,
  readDocument,
} from '../src/documents.ts'
import { encodeGamekit413 } from '../src/gamekit413.ts'
import { writeTextTable } from '../src/textTable.ts'
import { blank } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'

const t = (_ru: string, en: string) => en
const local = (name: string, bytes: Uint8Array) => new File([new Uint8Array(bytes)], name)

test('renamed library text DAT is identified from a verified local fingerprint, retaining its exact name and bytes', async () => {
  const bytes = await readFile('public/originals/sysstring-ru.dat')
  const name = 'archive.Русский.backup.DAT'
  const doc = await readDocument(local(name, bytes), t)
  assert.ok(isTextDocument(doc))
  assert.equal(doc.profile, 'sysstring')
  assert.equal(doc.name, name)
  assert.equal(doc.sourceFilename, name)
  assert.deepEqual(
    Buffer.from(await makeScrydeDocument({ kind: 'text', doc, rows: doc.rows }, 'dat', t)),
    bytes,
  )
})

test('renamed edited SystemMsg with a non-DAT extension is structurally detected without a library match', async () => {
  const rows = [{ ...blank(987654), message: 'Уникальное тестовое сообщение' }]
  const bytes = await encodeGamekit413(writePlain(rows, 'Interlude'))
  const doc = await readDocument(local('custom.backup', bytes), t)
  assert.equal(documentProfile(doc), 'systemmsg')
  assert.equal(doc.name, 'custom.backup')
  assert.deepEqual(doc.rows, rows)
})

test('unknown edited ID/ASCF table remains ambiguous and requires just the compatible schema choice', async () => {
  const rows = [{ id: 988765, text: 'Изменённая строка', mode: 'u' as const, terminated: true }]
  const bytes = await encodeGamekit413(writeTextTable(rows, t))
  const file = local('my-custom-name.dat', bytes)
  await assert.rejects(
    readDocument(file, t),
    (err: unknown) =>
      err instanceof ProfileRequiredError &&
      err.candidates.includes('sysstring') &&
      err.candidates.includes('npcstring') &&
      !err.candidates.includes('systemmsg'),
  )
  const doc = await readDocument(file, t, 'npcstring')
  assert.ok(isTextDocument(doc))
  assert.equal(doc.name, file.name)
  assert.deepEqual(doc.rows, rows)
})
