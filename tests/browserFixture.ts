import { test, type Page } from '@playwright/test'
import { hasLocalDatFixtures, readScrydeFixture } from './localFixture.ts'

export function fixtureBytes(name: string): Buffer {
  test.skip(!hasLocalDatFixtures, 'Private DAT fixtures are not installed.')
  return readScrydeFixture(name)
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
