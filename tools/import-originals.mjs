// Local, explicit import only. Never write into the source directory.
import { readFile, mkdir, writeFile, readdir, realpath, lstat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const project = fileURLToPath(new URL('../', import.meta.url))
const target = path.resolve(project, 'public', 'originals')
const catalog = path.resolve(project, 'src', 'catalog.json')
const dir = process.argv[2]
if (!dir) throw Error('Usage: npm run originals -- "C:\\Games\\Scryde"')
const input = await realpath(dir)
const nested = (base, sub) => {
  const relative = path.relative(base, sub)
  return (
    !relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
  )
}
if (nested(input, target) || nested(target, input)) throw Error('Source and destination must be separate.')
const entries = []
const files = []
async function find(root) {
  for (const f of await readdir(root, { withFileTypes: true })) {
    const full = path.join(root, f.name)
    if (f.isSymbolicLink()) continue
    if (f.isDirectory()) await find(full)
    else if (f.isFile() && /\.dat$/i.test(f.name)) files.push(full)
  }
}
await find(input)
if (!files.length) throw Error('No DAT files found.')
await mkdir(target, { recursive: true })
if ((await lstat(target)).isSymbolicLink() || !nested(await realpath(project), await realpath(target)))
  throw Error('Unexpected output directory')
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = new Set()
for (const full of files.sort()) {
  const name = path.basename(full)
  if (!/^[a-zA-Z0-9_.-]+\.dat$/i.test(name) || paths.has(name.toLowerCase()))
    throw Error('Ambiguous filename: ' + name)
  paths.add(name.toLowerCase())
  const bytes = await readFile(full)
  const sha256 = digest(bytes)
  // Strict allowlist: no other client containers belong in this collection.
  if (bytes.subarray(0, 28).toString('utf16le') !== 'GamekitData413') continue
  const tag = 'GamekitData413'
  const out = path.join(target, name)
  try {
    await writeFile(out, bytes, { flag: 'wx' })
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
  if ((await lstat(out)).isSymbolicLink() || digest(await readFile(out)) !== sha256)
    throw Error('Existing file differs; not overwritten: ' + name)
  entries.push({ name, bytes: bytes.length, tag, sha256 })
}
if (!entries.length) throw Error('No matching files.')
entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))
await writeFile(catalog, JSON.stringify(entries, null, 2) + '\n')
console.log(
  'Verified',
  entries.length,
  'originals;',
  entries.reduce((n, r) => n + r.bytes, 0),
  'bytes',
)
for (const tag of new Set(entries.map((f) => f.tag)))
  console.log(tag, entries.filter((f) => f.tag === tag).length)
