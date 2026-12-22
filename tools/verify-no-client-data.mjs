import { readdir, lstat } from 'node:fs/promises'
import { resolve, join } from 'node:path'

// Fail closed if a client table or a former library directory reaches Pages.
// This also catches stale files copied into dist by an external build step.
async function verify(dir) {
  const info = await lstat(dir)
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Unexpected public directory: ' + dir)
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink() || /\.dat$/i.test(entry.name) || /^originals$/i.test(entry.name))
      throw Error('Client data must not be published: ' + path)
    if (entry.isDirectory()) await verify(path)
  }
}

await verify(resolve('public'))
if (process.argv.includes('--dist')) await verify(resolve('dist'))
console.log(
  'Verified: no client DAT library in ' + (process.argv.includes('--dist') ? 'public or dist.' : 'public.'),
)
