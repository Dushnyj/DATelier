import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readScrydeFixture } from './localFixture.ts'

/** Restore the historical Gamekit envelope from the private normalized corpus. */
export function readLegacyGamekitFixture(path: string | URL): Buffer {
  return readScrydeFixture(basename(typeof path === 'string' ? path : fileURLToPath(path)))
}
