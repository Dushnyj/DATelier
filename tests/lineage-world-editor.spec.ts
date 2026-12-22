import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeLineage413 } from '../src/lineage413.ts'
import { parseDocument, isStructuredDocument } from '../src/documents.ts'
import { readStructuredTable, type StructuredRow } from '../src/structuredTable.ts'
import type { StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inspector = (page: Page) => page.locator('.structuredInspector')
const dictionary = (page: Page) => page.locator('.structuredDictionary')
const field = (page: Page, key: string) => inspector(page).locator(`[data-field="${key}"]`)
const array = (page: Page, key: string) => field(page, key).locator('.structuredArray')
const tab = (page: Page, name: string) => inspector(page).getByRole('button', { name, exact: true }).click()

async function open(page: Page, name: string, profile: StructuredProfileId, key: string) {
  const source = await parseDocument(name, await readFile('public/originals/' + name), t)
  if (!isStructuredDocument(source) || source.profile !== profile) throw Error('Invalid original fixture')
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
  const selected = dictionary(page).getByRole('option', { selected: true })
  await expect(selected).toHaveAttribute('aria-setsize', String(source.rows.length), { timeout: 15000 })
  if ((await selected.getAttribute('data-record-key')) !== key) {
    await dictionary(page).locator('#list-query').fill(key)
    await dictionary(page).locator(`[data-record-key="${key}"]`).click()
  }
  await expect(selected).toHaveAttribute('data-record-key', key)
  return source.rows
}

async function download(page: Page, filename: string, profile: StructuredProfileId) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 90000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe(filename)
  const bytes = await readFile(await file.path())
  expect(new TextDecoder('utf-16le').decode(bytes.subarray(0, 28))).toEqual('Lineage2Ver413')
  return readStructuredTable(await decodeLineage413(bytes), profile, t)
}

function change(rows: StructuredRow[], id: string, patch: StructuredRow['values']) {
  return rows.map((row) => (row.id === id ? { ...row, values: { ...row.values, ...patch } } : row))
}

test('AdditionalEffect: direct effect editing and exact original encrypted filename', async ({ page }) => {
  const profile = 'additionaleffect'
  const name = 'additionaleffect.dat'
  const rows = await open(page, name, profile, '15547')
  const resource = field(page, 'name').getByRole('textbox')
  await expect(resource).toHaveValue('GamekitEffect.weapon_perezhammer')
  await resource.fill('GamekitEffect.Test')
  await expect(page.locator('.preview')).toHaveCount(0)
  const saved = await download(page, name, profile)
  expect(saved).toEqual(
    change(rows, '15547', { name: { text: 'GamekitEffect.Test', mode: 'a', terminated: true } }),
  )
})

test('ZoneName: ASCF conversion, geometry and immutable six-coordinate count', async ({ page }) => {
  const profile = 'zonename'
  const name = 'ZoneName-e.dat'
  const rows = await open(page, name, profile, '0')
  await expect(field(page, 'zone_name').getByRole('textbox')).toHaveValue('Neutral Waterways')
  await field(page, 'zone_name').getByRole('textbox').fill('Новая зона')
  await expect(field(page, 'zone_name').locator('.structuredCodec summary')).toContainText('UTF-16LE')
  await tab(page, 'Геометрия')
  const coords = array(page, 'coords')
  await expect(coords).toHaveAttribute('data-count', '6')
  await expect(coords.getByRole('button', { name: 'Элемент', exact: true })).toHaveCount(0)
  await coords.locator('.structuredArrayRow').first().getByRole('textbox').fill('-12345')
  await field(page, 'top_z').locator('.structuredFloatDecimal').fill('1024.5')
  await field(page, 'top_z').locator('.structuredFloatDecimal').press('Enter')
  const saved = await download(page, name, profile)
  expect(saved).toEqual(
    change(rows, '0', {
      zone_name: { text: 'Новая зона', mode: 'u', terminated: true },
      coords: [-12345, -1, -1, -1, -1, -1],
      top_z: { bits: 0x44801000 },
    }),
  )
})

test('QuestName: compound stage lookup and independent counted objectives', async ({ page }) => {
  test.setTimeout(120000)
  const profile = 'questname'
  const name = 'questname-ru.dat'
  const rows = await open(page, name, profile, '1:1')
  await expect(dictionary(page).locator('.head')).toContainText('Этап')
  await expect(field(page, 'main_name').getByRole('textbox')).toHaveValue('Любовное послание')
  await field(page, 'main_name').getByRole('textbox').fill('Новый квест')
  await tab(page, 'Задачи')
  const items = array(page, 'items')
  const amounts = array(page, 'num_items')
  await expect(items).toHaveAttribute('data-count', '0')
  await expect(amounts).toHaveAttribute('data-count', '0')
  await items.getByRole('button', { name: 'Элемент', exact: true }).click()
  await items.locator('.structuredArrayRow').last().getByRole('textbox').fill('1864')
  await items.getByRole('button', { name: 'Элемент', exact: true }).click()
  await items.locator('.structuredArrayRow').last().getByRole('textbox').fill('57')
  await amounts.getByRole('button', { name: 'Элемент', exact: true }).click()
  await amounts.locator('.structuredArrayRow').last().getByRole('textbox').fill('3')
  await expect(items).toHaveAttribute('data-count', '2')
  await expect(amounts).toHaveAttribute('data-count', '1')
  const saved = await download(page, name, profile)
  expect(saved).toEqual(
    change(rows, '1:1', {
      main_name: { text: 'Новый квест', mode: 'u', terminated: true },
      items: [1864, 57],
      num_items: [3],
    }),
  )
})
