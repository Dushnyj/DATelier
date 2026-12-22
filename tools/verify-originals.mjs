import { readFile, readdir, lstat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'

const index = JSON.parse(await readFile(new URL('../src/catalog.json', import.meta.url), 'utf8'))
const source = resolve('public/originals')
const output = resolve('dist/originals')
if (!index.length || new Set(index.map((f) => f.name.toLowerCase())).size !== index.length)
  throw Error('Missing or ambiguous file index.')
for (const row of index) {
  if (
    !['GamekitData413', 'Lineage2Ver413'].includes(row.tag) ||
    !/^[a-z0-9._-]+\.dat$/i.test(row.name) ||
    !/^[a-f0-9]{64}$/.test(row.sha256)
  )
    throw Error('Invalid catalog entry.')
}
async function check(dir) {
  if ((await lstat(dir)).isSymbolicLink()) throw Error('Symlinks not allowed.')
  const files = await readdir(dir, { withFileTypes: true })
  if (files.length !== index.length || files.some((f) => !f.isFile()))
    throw Error('Expected one flat directory with exactly ' + index.length + ' files: ' + dir)
  const names = new Set(files.map((f) => f.name))
  let size = 0
  for (const record of index) {
    if (!names.has(record.name)) throw Error('Missing ' + record.name)
    const data = await readFile(join(dir, record.name))
    if (
      data.length !== record.bytes ||
      data.subarray(0, 28).toString('utf16le') !== record.tag ||
      createHash('sha256').update(data).digest('hex') !== record.sha256
    )
      throw Error('Unexpected contents: ' + record.name)
    size += data.length
  }
  console.log('Verified ' + index.length + ' files (' + size + ' bytes): ' + dir)
}
const full = existsSync(source)
if (full) await check(source)
else console.log('Catalog only: ' + index.length + ' entries.')
if (process.argv.includes('--dist')) {
  if (full !== existsSync(output)) throw Error('Source and output library differ.')
  if (full) await check(output)
}
