import { test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { originalFiles } from '../src/catalog.ts'

export function publishedOriginalPath(name: string) {
  const entry = originalFiles.find((item) => item.name.toLowerCase() === name.toLowerCase())
  if (!entry) throw Error('Unknown published original fixture: ' + name)
  return join('public/originals', entry.name)
}

export function fixtureBytes(name: string): Buffer {
  // The actual public library is available in CI; there is no need to skip
  // browser fixtures on an ordinary checkout. Keep the explicit lean-test mode.
  test.skip(process.env.DATELIER_SKIP_LOCAL_FIXTURES === '1', 'Explicit no-fixtures browser run.')
  return readFileSync(publishedOriginalPath(name))
}

export function fixtureFile(name: string) {
  return { name, mimeType: 'application/octet-stream', buffer: fixtureBytes(name) }
}

export async function chooseScrydeFixture(page: Page, name: string, label = 'Открыть файл') {
  const file = fixtureFile(name)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: label, exact: true }).click()
  await (await chooser).setFiles(file)
}
