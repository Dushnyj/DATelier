import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import { writeTextTable, readTextTable, type TextRow } from '../src/textTable.ts'

const t = (_ru: string, en: string) => en
const row = (id: number, text: string, mode: TextRow['mode'] = 'a', terminated = true): TextRow => ({
  id,
  text,
  mode,
  terminated,
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const resultRow = (page: Page, id: number) => page.locator(`.compare-row[data-id="${id}"]`)
async function dat(name: string, rows: TextRow[]) {
  return {
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await encodeGamekit413(writeTextTable(rows, t), 'Lineage2Ver413')),
  }
}
async function chooseFile(page: Page, buttonName: string, file: Awaited<ReturnType<typeof dat>>) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, buttonName).click()
  await (await chooser).setFiles(file)
}

test('ASCF comparison rejects other schemas, identifies binary differences and transfers with reversible history', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./')
  const baseOnly = row(2, 'Working only')
  const unchanged = row(4, 'Same')
  const before = row(1, 'Class')
  const after = row(1, 'Класс', 'u', false)
  const newRecord = row(3, 'Новое', 'u')
  const base = [baseOnly, before, unchanged]
  const donor = [after, newRecord, unchanged]
  await chooseFile(page, 'Открыть файл', await dat('classinfo-e.dat', base))
  await button(page, 'Сравнить').click()
  const source = page.getByRole('combobox', { name: 'Источник сравнения' })
  if (await source.count()) {
    const sources = await source.locator('option').allTextContents()
    expect(sources.filter((s) => s.includes('.dat')).every((s) => s.includes('classinfo-'))).toBe(true)
  }
  await chooseFile(page, 'Открыть второй файл', await dat('npcstring-ru.dat', donor))
  await expect(page.getByRole('alert')).toContainText('Структуры документов различаются')
  await button(page, 'Понятно').click()
  await chooseFile(page, 'Открыть второй файл', await dat('classinfo-ru.dat', donor))
  const changed = resultRow(page, 1)
  await expect(changed.locator('[data-side="base"]')).toContainText('Class')
  await expect(changed.locator('[data-side="other"]')).toContainText('Класс')
  await expect(changed.locator('[data-side="other"]')).toContainText('UTF-16LE')
  await changed.getByRole('button', { name: 'Текст · Кодировка · Терминатор · #1' }).click()
  const details = page.getByRole('dialog', { name: 'Различия · #1' })
  await expect(details.locator('[data-field="text"] [data-side="base"]')).toHaveText('Class')
  await expect(details.locator('[data-field="text"] [data-side="other"]')).toHaveText('Класс')
  await expect(details.locator('[data-field="mode"] [data-side="other"]')).toHaveText('u · UTF-16LE')
  await expect(details.locator('[data-field="terminated"] [data-side="other"]')).toHaveText('Нет')
  await expect(details.locator('.diffMiniPreview')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(resultRow(page, 2).getByRole('checkbox')).toBeDisabled()
  await expect(resultRow(page, 3)).toContainText('Только в источнике')
  await page.getByRole('checkbox', { name: 'Выбрать все найденные' }).check()
  await button(page, 'Перенести (2)').click()
  await expect(page.getByRole('dialog')).toContainText('разных языков')
  await button(page, 'Применить').click()
  await expect(changed).toHaveCount(0)
  await expect(resultRow(page, 2)).toBeVisible()
  await expect(resultRow(page, 3)).toHaveCount(0)
  await button(page, 'Отменить (Ctrl+Z)').click()
  await expect(changed).toBeVisible()
  await expect(resultRow(page, 3)).toBeVisible()
  await button(page, 'Повторить (Ctrl+Y)').click()
  await expect(changed).toHaveCount(0)
  await button(page, 'Редактор').click()
  await button(page, 'Скачать').click()
  await page.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  const bytes = await readFile(await (await download).path())
  const decoded = await decodeGamekit413WithProfile(bytes)
  expect(decoded.crcProfile).toBe('Lineage2Ver413')
  expect(readTextTable(decoded.payload, t)).toEqual([baseOnly, after, unchanged, newRecord])
  expect(errors).toEqual([])
})
