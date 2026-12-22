// Optional developer-only fixtures. This command never writes public assets
// and never modifies a supplied file. Only the recorded regression corpus
// can be imported; local user files belong in the browser's Open dialog.
import { readFile, mkdir, writeFile, readdir, realpath, lstat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { resolve, join, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = await realpath(fileURLToPath(new URL('../', import.meta.url)))
const target = join(project, 'fixtures', 'local', 'scryde-high-five')
const history = JSON.parse(await readFile(join(project, 'docs', 'library-source.json'), 'utf8'))
const byName = new Map(history.map((record) => [record.name.toLowerCase(), record]))
const published = JSON.parse(await readFile(join(project, 'src', 'originals.json'), 'utf8'))
const publishedByName = new Map(published.map((record) => [record.name.toLowerCase(), record.sha256]))
const digest = (data) => createHash('sha256').update(data).digest('hex')
const inputs = process.argv.slice(2)
if (!inputs.length) throw Error('Usage: npm run fixtures -- "C:\\folder-of-local-copies" [another-folder]')
const within = (base, child) => {
  const r = relative(base, child)
  return !r || (!isAbsolute(r) && r !== '..' && !r.startsWith('..' + sep))
}
const roots = await Promise.all(inputs.map((input) => realpath(input)))
for (const root of roots) {
  if (within(root, target) || within(target, root))
    throw Error('Fixture source and destination must be separate.')
}
await mkdir(target, { recursive: true })
if ((await lstat(target)).isSymbolicLink() || (await realpath(target)) !== target)
  throw Error('Unexpected fixture destination: ' + target)
let imported = 0
let matched = 0
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      await walk(file)
      continue
    }
    if (!entry.isFile()) continue
    const record = byName.get(entry.name.toLowerCase())
    if (!record) continue
    const data = await readFile(file)
    const sha = digest(data)
    if (
      sha !== record.sha256 &&
      sha !== record.normalizedSha256 &&
      sha !== publishedByName.get(record.name.toLowerCase())
    )
      continue
    if (sha !== record.normalizedSha256) {
      data.set(Buffer.from('Lineage2Ver413', 'utf16le'))
      const end = data.length - 20
      data.fill(0, end)
      data.writeUInt32LE(crc32(data.subarray(0, end)), end + 12)
    }
    if (digest(data) !== record.normalizedSha256) throw Error('Unexpected normalized hash: ' + file)
    matched++
    const output = join(target, record.name)
    if (existsSync(output)) {
      if (!(await lstat(output)).isFile() || digest(await readFile(output)) !== record.normalizedSha256)
        throw Error('Existing fixture differs; not overwritten: ' + output)
      continue
    }
    await writeFile(output, data, { flag: 'wx' })
    imported++
  }
}
for (const root of roots) await walk(root)
if (!matched) throw Error('No matching historical regression fixtures found.')
console.log(`Matched ${matched} source copies; imported ${imported} private fixtures into ${target}.`)
