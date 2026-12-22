import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeDatContainer } from '../src/datContainer.ts'
import { readStructuredTable } from '../src/structuredTable.ts'
const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const nameInput = (page: Page) => editor(page).locator('[data-field="name"] textarea')
async function download(page: Page, format: string) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption(format)
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
async function open(page: Page, name: string, bytes: Uint8Array) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Открыть файл').click()
  await (await chooser).setFiles({ name, buffer: Buffer.from(bytes), mimeType: 'application/octet-stream' })
}
test('create and duplicate skills by ID + level, export all formats and choose a renamed DAT schema', async ({
  page,
}) => {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: 'skillname-ru.dat' }).click()
  await button(page, 'Новый документ').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя файла')).toHaveValue('skillname-ru.dat')
  await button(page, 'Создать').click()
  await page
    .locator('.structuredDictionary .toolbar')
    .getByRole('button', { name: 'Добавить', exact: true })
    .click()
  await dialog.getByLabel('ID', { exact: true }).fill('99')
  await dialog.getByLabel('Уровень', { exact: true }).fill('1')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await nameInput(page).fill('Первый уровень')
  await editor(page).getByRole('button', { name: 'Дублировать', exact: true }).click()
  await expect(dialog.getByLabel('ID', { exact: true })).toHaveValue('99')
  await expect(dialog.getByLabel('Уровень', { exact: true })).toHaveValue('2')
  await dialog.getByLabel('Уровень', { exact: true }).fill('1')
  await expect(dialog.getByRole('button', { name: 'Добавить', exact: true })).toBeDisabled()
  await dialog.getByLabel('Уровень', { exact: true }).fill('2')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await nameInput(page).fill('Второй уровень')
  const dat = await download(page, 'dat')
  expect(dat.name).toBe('skillname-ru.dat')
  const decoded = await decodeDatContainer(dat.bytes)
  expect(decoded.container).toBe('GamekitData413')
  expect(decoded.crcProfile).toBe('GamekitData413')
  const rows = readStructuredTable(decoded.payload, 'skillname', t)
  expect(rows.map((r) => r.id)).toEqual(['99:1', '99:2'])
  expect(rows.map((r) => r.values.name)).toEqual([
    { text: 'Первый уровень', mode: 'u', terminated: true },
    { text: 'Второй уровень', mode: 'u', terminated: true },
  ])
  await open(page, 'my-renamed.dat', dat.bytes)
  await expect(dialog).toContainText('Имя файла не определяет тип записей')
  await dialog.getByRole('combobox', { name: 'Тип таблицы' }).selectOption('skillname')
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click()
  await expect(nameInput(page)).toHaveValue('Первый уровень')
  for (const format of ['json', 'txt']) {
    const file = await download(page, format)
    await open(page, 'another-name.' + format, file.bytes)
    await expect(nameInput(page)).toHaveValue('Первый уровень')
    await expect(page.locator('.structuredDictionary [data-record-key="99:2"]')).toBeVisible()
  }
})
