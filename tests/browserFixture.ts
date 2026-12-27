import type { Page } from '@playwright/test'
import { readOriginal } from './originals.ts'

export { readOriginal as fixtureBytes }

export function fixtureFile(name: string) {
  return { name, mimeType: 'application/octet-stream', buffer: readOriginal(name) }
}

export async function chooseScrydeFixture(page: Page, name: string, label = 'Открыть файл') {
  const file = fixtureFile(name)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: label, exact: true }).click()
  await (await chooser).setFiles(file)
}
