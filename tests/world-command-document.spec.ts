import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeDatContainer } from '../src/datContainer.ts'
import { readStructuredTable } from '../src/structuredTable.ts'
import { getStructuredProfile } from '../src/structuredProfiles.ts'
import { parseDocument, isStructuredDocument } from '../src/documents.ts'
const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
async function download(page: Page, format: 'dat' | 'json' | 'txt') {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption(format)
  const pending = page.waitForEvent('download', { timeout: 15000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
test('new and duplicated command aliases may share exact numeric id/nbr, but never the alias key', async ({
  page,
}) => {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: 'commandname-e.dat' }).click()
  await button(page, 'Новый документ').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя файла')).toHaveValue('commandname-e.dat')
  await dialog.getByRole('button', { name: 'Создать' }).click()
  await table(page).locator('.toolbar').getByRole('button', { name: 'Добавить', exact: true }).click()
  const descriptor = getStructuredProfile('commandname')
  const label = (key: string) => descriptor.fields.find((f) => f.key === key)!.label[0]
  const alias = dialog.getByLabel(label('name'), { exact: true })
  const id = dialog.getByLabel(label('id'), { exact: true })
  const nbr = dialog.getByLabel(label('nbr'), { exact: true })
  await alias.fill('a')
  await id.fill('8')
  await nbr.fill('9')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(table(page).locator('[data-record-key="@a"]')).toBeVisible()
  await editor(page).getByRole('button', { name: 'Дублировать', exact: true }).click()
  await expect(id).toHaveValue('8')
  await expect(nbr).toHaveValue('9')
  await alias.fill('a')
  await expect(dialog.getByRole('button', { name: 'Добавить', exact: true })).toBeDisabled()
  await alias.fill('attack')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(table(page).locator('[data-record-key="@attack"]')).toBeVisible()
  await expect(table(page).locator('[data-record-key="@a"]')).toBeVisible()
  // Deleting an alias must not delete the other record with identical IDs.
  await table(page).locator('[data-record-key="@a"]').click()
  await editor(page).getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(dialog).toContainText('#a')
  await expect(dialog).not.toContainText('#@a')
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(table(page).locator('[data-record-key="@a"]')).toHaveCount(0)
  await expect(table(page).locator('[data-record-key="@attack"]')).toBeVisible()
  await button(page, 'Отменить (Ctrl+Z)').click()
  await expect(table(page).locator('[data-record-key="@a"]')).toBeVisible()
  const expected = [
    { id: '@a', values: { nbr: 9, id: 8, name: { text: 'a', mode: 'a', terminated: true } } },
    { id: '@attack', values: { nbr: 9, id: 8, name: { text: 'attack', mode: 'a', terminated: true } } },
  ]
  const dat = await download(page, 'dat')
  const decoded = await decodeDatContainer(dat.bytes)
  expect(decoded.container).toBe('GamekitData413')
  expect(decoded.crcProfile).toBe('Lineage2Ver413')
  expect(readStructuredTable(decoded.payload, 'commandname', t)).toEqual(expected)
  for (const format of ['json', 'txt'] as const) {
    const file = await download(page, format)
    const reopened = await parseDocument('renamed.' + format, file.bytes, t)
    expect(isStructuredDocument(reopened)).toBe(true)
    expect(reopened.rows).toEqual(expected)
  }
})
