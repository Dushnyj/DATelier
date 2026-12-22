import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeDatContainer } from '../src/datContainer.ts'
import { readTextTable, writeTextTable } from '../src/textTable.ts'

const t = (_ru: string, en: string) => en
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const text = (p: Page) => p.locator('.textInspector textarea')
async function open(page: Page, name: string, bytes: Uint8Array) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Открыть файл').click()
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) })
}
async function download(page: Page, format: string) {
  await button(page, 'Скачать').click()
  await page.getByRole('combobox', { name: 'Формат', exact: true }).selectOption(format)
  const pending = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

test('renamed ID/ASCF file requires explicit identity and keeps it in JSON', async ({ page }) => {
  const rows = [{ id: 8, text: 'Instance', mode: 'a' as const, terminated: true }]
  await page.goto('./')
  await open(page, 'renamed.dat', writeTextTable(rows, t))
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Имя файла не определяет тип записей')
  await dialog.getByRole('combobox', { name: 'Тип таблицы' }).selectOption('instantzonedata')
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click()
  await expect(text(page)).toHaveValue('Instance')
  await expect(page.locator('.textSchema')).toContainText('Названия инстансов')
  await text(page).fill('Переименованный инстанс')
  const project = await download(page, 'json')
  expect(JSON.parse(project.bytes.toString('utf8'))).toMatchObject({
    profile: 'instantzonedata',
    rows: [{ id: 8, text: 'Переименованный инстанс', mode: 'u', terminated: true }],
  })
  await open(page, 'custom-project.json', project.bytes)
  await expect(text(page)).toHaveValue('Переименованный инстанс')
  await expect(page.locator('.textSchema')).toContainText('Названия инстансов')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('new text document from supported schemas exports client DAT and a reopenable TSV', async ({
  page,
}) => {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: 'classinfo-ru.dat' }).click()
  await button(page, 'Новый документ').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя файла')).toHaveValue('classinfo-ru.dat')
  await expect(dialog).toContainText('Информация о классах')
  await button(page, 'Создать').click()
  await page
    .locator('.textDictionary .toolbar')
    .getByRole('button', { name: 'Добавить', exact: true })
    .click()
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  const value = 'Class\tкласс\nописание'
  await text(page).fill(value)
  const dat = await download(page, 'dat')
  expect(dat.name).toBe('classinfo-ru.dat')
  const decoded = await decodeDatContainer(dat.bytes)
  expect(decoded.container).toBe('GamekitData413')
  expect(decoded.crcProfile).toBe('Lineage2Ver413')
  expect(readTextTable(decoded.payload, t)).toEqual([{ id: 1, text: value, mode: 'u', terminated: true }])
  await open(page, dat.name, dat.bytes)
  await expect(text(page)).toHaveValue(value)
  const tsv = await download(page, 'txt')
  expect(tsv.bytes.toString('utf8')).toContain('id\tname\n1\tu,Class\\tкласс\\nописание\\0')
  await open(page, tsv.name, tsv.bytes)
  await expect(text(page)).toHaveValue(value)
  await expect(page.locator('.textSchema')).toContainText('Информация о классах')
})
