import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import {
  createStructuredRow,
  readStructuredTable,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import type { StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const resultRow = (page: Page, id: string) => page.locator(`.compare-row[data-id="${id}"]`)
const skill = (id: number, level: number, name: string, description: string, mode: 'a' | 'u' = 'a') => {
  const row = createStructuredRow('skillname', [id, level])
  row.values.name = { text: name, mode, terminated: true }
  row.values.description = { text: description, mode, terminated: true }
  return row
}
async function dat(name: string, profile: StructuredProfileId, rows: StructuredRow[]) {
  return {
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await encodeGamekit413(writeStructuredTable(rows, profile, t), 'GamekitData413')),
  }
}
async function chooseFile(page: Page, buttonName: string, file: Awaited<ReturnType<typeof dat>>) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, buttonName).click()
  await (await chooser).setFiles(file)
}

test('structured comparison distinguishes skill ID and level, transfers selected groups and preserves base-only rows', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('./')
  const one = skill(42, 1, 'Skill A', 'Keep A')
  const two = skill(42, 2, 'Skill B', 'Keep B')
  const local = skill(42, 3, 'Only local', 'Keep C')
  const source = skill(42, 2, 'Навык B', 'Описание B', 'u')
  const added = skill(42, 10, 'Новый', 'Описание', 'u')
  const base = [two, one, local]
  await chooseFile(page, 'Открыть файл', await dat('skillname-e.dat', 'skillname', base))
  await button(page, 'Сравнить').click()
  await chooseFile(
    page,
    'Открыть второй файл',
    await dat('npcname-ru.dat', 'npcname', [createStructuredRow('npcname', [42])]),
  )
  await expect(page.getByRole('alert')).toContainText('Структуры документов различаются')
  await button(page, 'Понятно').click()
  await chooseFile(
    page,
    'Открыть второй файл',
    await dat('skillname-ru.dat', 'skillname', [one, source, added]),
  )
  await expect(page.locator('.compare-list-head .compare-id-column')).toContainText('ID : Уровень')
  await expect(resultRow(page, '42:1')).toHaveCount(0)
  await expect(resultRow(page, '42:2')).toBeVisible()
  await expect(resultRow(page, '42:3').getByRole('checkbox')).toBeDisabled()
  await expect(resultRow(page, '42:10')).toContainText('Только в источнике')
  await expect(page.locator('.compare-row').last()).toHaveAttribute('data-id', '42:10')
  await resultRow(page, '42:2').getByRole('button', { name: 'Основное · #42:2' }).click()
  const detail = page.getByRole('dialog', { name: 'Различия · #42:2' })
  await expect(detail.locator('[data-field="name"] [data-side="base"]')).toContainText('Skill B')
  await expect(detail.locator('[data-field="name"] [data-side="other"]')).toContainText('UTF-16LE')
  await page.keyboard.press('Escape')
  await button(page, 'Описание').click()
  await page.getByRole('checkbox', { name: 'Выбрать все найденные' }).check()
  await button(page, 'Перенести (2)').click()
  await expect(page.getByRole('dialog')).toContainText('разных языков')
  await button(page, 'Применить').click()
  await expect(resultRow(page, '42:2')).toHaveCount(0)
  await expect(resultRow(page, '42:10')).toHaveCount(0)
  await expect(resultRow(page, '42:3')).toBeVisible()
  await button(page, 'Отменить (Ctrl+Z)').click()
  await expect(resultRow(page, '42:2')).toBeVisible()
  await button(page, 'Повторить (Ctrl+Y)').click()
  await expect(resultRow(page, '42:2')).toHaveCount(0)
  await button(page, 'Редактор').click()
  await button(page, 'Скачать').click()
  await page.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  const bytes = await readFile(await (await download).path())
  const decoded = await decodeGamekit413WithProfile(bytes)
  expect(decoded.crcProfile).toBe('GamekitData413')
  expect(readStructuredTable(decoded.payload, 'skillname', t)).toEqual([
    { ...two, values: { ...two.values, name: source.values.name } },
    one,
    local,
    added,
  ])
  expect(errors).toEqual([])
})
