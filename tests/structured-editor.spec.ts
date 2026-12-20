import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable } from '../src/structuredTable.ts'

const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
const query = (page: Page) => table(page).locator('#list-query')
const record = (page: Page, id: string) => table(page).locator('[data-record-key="' + id + '"]')
const field = (page: Page, key: string) => editor(page).locator('[data-field="' + key + '"]')

async function open(page: Page, filename: string) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: filename }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await page.getByRole('button', { name: 'Редактировать оригинал', exact: true }).click()
  await editor(page).waitFor()
}

test('SkillName keeps levels separate, virtualizes the complete table and edits one ASCF value', async ({
  page,
}) => {
  await open(page, 'skillname-e.dat')
  await expect(table(page).getByRole('option').first()).toHaveAttribute('aria-setsize', '73049')
  expect(await table(page).getByRole('option').count()).toBeLessThan(200)
  const levelHeader = table(page).locator('.structuredRecord.head .keyColumn')
  await expect(levelHeader).toHaveText('Уровень')
  expect(await levelHeader.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await query(page).fill('1:2')
  await expect(record(page, '1:2')).toBeVisible()
  await record(page, '1:2').click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Triple Slash')
  await field(page, 'name').locator('textarea').fill('Тройной удар — тест')
  await expect(
    field(page, 'name')
      .getByText(/UTF-16LE/)
      .first(),
  ).toBeVisible()
  await expect(record(page, '1:2')).toContainText('Тройной удар — тест')
  await query(page).fill('1:1')
  await record(page, '1:1').click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Triple Slash')
  await query(page).fill('1:2')
  await record(page, '1:2').click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Тройной удар — тест')
  await editor(page).getByRole('button', { name: 'Восстановить исходную запись' }).click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Triple Slash')
})

test('NpcName exposes real RGB without conflating the reserved fourth byte and preserves embedded NUL', async ({
  page,
}) => {
  await open(page, 'npcname-e.dat')
  await query(page).fill('32')
  await record(page, '32').click()
  await expect(field(page, 'rgb').locator('input[type=color]')).toHaveValue('#9ce8a9')
  await expect(field(page, 'rgb').getByRole('textbox', { name: 'Цвет RGB в HEX' })).toHaveAttribute(
    'type',
    'text',
  )
  await field(page, 'rgb').locator('input[type=color]').fill('#123456')
  await expect(field(page, 'rgb').locator('input[type=color]')).toHaveValue('#123456')
  await editor(page).getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(field(page, 'reserved1').locator('input')).toHaveValue('255')
  await query(page).fill('579')
  await record(page, '579').click()
  await editor(page).getByRole('button', { name: 'Основное', exact: true }).click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Sweet Juices\\0')
})

test('ItemName edits literal set arrays and independent counters; exports the exact typed values', async ({
  page,
}) => {
  test.setTimeout(90000)
  await open(page, 'itemname-e.dat')
  await expect(table(page).getByRole('option').first()).toHaveAttribute('aria-setsize', '25450')
  await query(page).fill('356')
  await record(page, '356').click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Full Plate Armor')
  await editor(page).getByRole('button', { name: 'Комплект', exact: true }).click()
  const counter = field(page, 'supercnt0').locator('input')
  const array = field(page, 'set_ids')
  await expect(counter).toHaveValue('1')
  await expect(array.locator('textarea')).toHaveCount(3)
  await array.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(array.locator('textarea')).toHaveCount(4)
  await array.locator('textarea').last().fill('9876, 12')
  await array.getByRole('button', { name: 'Удалить элемент 2', exact: true }).click()
  await expect(array.locator('textarea')).toHaveCount(3)
  await expect(counter).toHaveValue('1')
  await editor(page).getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(field(page, 'popup').locator('input')).toHaveValue('-1')
  await expect(field(page, 'unk1').locator('input')).toHaveCount(9)
  await field(page, 'unk1').locator('input').nth(8).fill('A5')
  await page.getByRole('button', { name: 'Скачать', exact: true }).click()
  await page.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const download = page.waitForEvent('download', { timeout: 80000 })
  await page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  await expect(page.getByRole('progressbar', { name: 'Ход экспорта DAT' })).toBeVisible()
  const decoded = await decodeGamekit413WithProfile(await readFile(await (await download).path()))
  const rows = readStructuredTable(decoded.payload, 'itemname', (_ru, en) => en)
  const actual = rows.find((row) => row.id === '356')!
  expect(actual.values.supercnt0).toBe(1)
  expect(actual.values.set_ids).toEqual(['2414', '2462', '9876, 12'])
  expect(actual.values.set_extra_ids).toEqual(['2497'])
  expect(actual.values.unk1).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 165])
  expect(actual.values.popup).toBe(-1)
})

test('GameTip retains raw UINT values and works at mobile width', async ({ page }) => {
  await open(page, 'gametip-e.dat')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(table(page).getByRole('option').first()).toHaveAttribute('aria-setsize', '254')
  await record(page, '1').click()
  const enabled = field(page, 'enable').locator('input')
  await expect(enabled).toHaveValue('1')
  await enabled.fill('7')
  await expect(enabled).toHaveValue('7')
  await enabled.fill('4294967296')
  await expect(enabled).toHaveAttribute('aria-invalid', 'true')
  await field(page, 'tip').locator('textarea').focus()
  await expect(enabled).toHaveValue('7')
  await expect(field(page, 'tip').locator('textarea')).toHaveValue(/Drag Spiritshots/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await editor(page).getByRole('button', { name: 'К списку', exact: true }).click()
  await expect(table(page)).toBeVisible()
  await expect(record(page, '1')).toHaveAttribute('aria-selected', 'true')
})

for (const [file, count] of [
  ['npcname-ru.dat', '11503'],
  ['skillname-ru.dat', '73049'],
  ['itemname-ru.dat', '25450'],
  ['gametip-ru.dat', '254'],
]) {
  test(file + ' opens and exposes the full original record count', async ({ page }) => {
    await open(page, file)
    await expect(table(page).getByRole('option').first()).toHaveAttribute('aria-setsize', count)
    await expect(editor(page).locator('textarea').first()).toBeVisible()
    expect(await table(page).getByRole('option').count()).toBeLessThan(200)
  })
}
