import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createWorkspace, getSchema } from '../src/sdk.ts'
import { originalFiles } from '../src/catalog.ts'

// Force the encoder path (not the original-byte shortcut), then check the reopened
// document. Only one table is retained at a time; no client or output path is used.
let count = 0
for (const { name: path, profile, sha256, crcProfile } of originalFiles) {
  const bytes = await readFile(new URL('../public/originals/' + path, import.meta.url))
  const digest = () => createHash('sha256').update(bytes).digest('hex')
  assert.equal(digest(), sha256, path)
  const workspace = createWorkspace([{ path, bytes, profile }])
  const output = await workspace.roundTrip(path)
  assert.equal(output.path, path)
  assert.equal(digest(), sha256, path)
  const doc = await createWorkspace([output]).open(path)
  assert.equal(doc.profile, profile, path)
  assert.equal(doc.container, 'GamekitData413', path)
  assert.equal(doc.crcProfile, crcProfile, path)
  assert.deepEqual(doc.schema.keyFields, getSchema(profile).keyFields)
  count += doc.rowCount
  console.log(path, doc.rowCount, doc.crcProfile)
}
console.log('Verified ' + originalFiles.length + ' original DAT files, ' + count + ' rows.')
