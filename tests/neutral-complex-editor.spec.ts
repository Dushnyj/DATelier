import { fixtureBytes, chooseScrydeFixture } from './browserFixture.ts'
import { test, expect, type Page, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeDatContainer } from '../src/datContainer.ts'
import { readStructuredTable, type StructuredRow } from '../src/structuredTable.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inspector = (page: Page) => page.locator('.structuredInspector')
const dictionary = (page: Page) => page.locator('.structuredDictionary')
const field = (page: Page, key: string) => inspector(page).locator(`[data-field="${key}"]`)
const array = (page: Page, key: string) => field(page, key).locator('.structuredArray')

async function open(page: Page, name: string) {
  await page.goto('./')
  await chooseScrydeFixture(page, name)
}
async function tab(page: Page, name: string) {
  const control = inspector(page).getByRole('button', { name, exact: true })
  if (await control.count()) await control.click()
}
async function select(page: Page, id: string, count: number) {
  const selected = dictionary(page).getByRole('option', { selected: true })
  await expect(selected).toHaveAttribute('aria-setsize', String(count), { timeout: 15000 })
  if ((await selected.getAttribute('data-record-key')) !== id) {
    await dictionary(page).locator('#list-query').fill(id)
    await dictionary(page).locator(`[data-record-key="${id}"]`).click()
    await expect(selected).toHaveAttribute('data-record-key', id)
  }
}
async function disabledOrAbsent(control: Locator) {
  if (await control.count()) await expect(control).toBeDisabled()
}
async function download(page: Page, profile: StructuredProfileId) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 90000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe(getStructuredProfile(profile).filename)
  const result = await decodeDatContainer(await readFile(await file.path()))
  return { ...result, rows: readStructuredTable(result.payload, profile, t) }
}
async function original(name: string, profile: StructuredProfileId) {
  const result = await decodeDatContainer(fixtureBytes(name))
  return { ...result, rows: readStructuredTable(result.payload, profile, t) }
}
function change(rows: StructuredRow[], id: string, patch: StructuredRow['values']) {
  return rows.map((row) => (row.id === id ? { ...row, values: { ...row.values, ...patch } } : row))
}

test('Recipe-c: editable material pairs and generated count preserve other recipes', async ({ page }) => {
  test.setTimeout(120000)
  const profile = 'recipe-c'
  const file = 'Recipe-c.dat'
  const source = await original(file, profile)
  await open(page, file)
  await select(page, '1', 1018)
  await tab(page, 'Материалы')
  const list = array(page, 'materials')
  await expect(list).toHaveAttribute('data-count', '2')
  await expect(list.locator('.structuredArrayRow').first().getByRole('textbox').nth(0)).toHaveValue('1864')
  await expect(list.locator('.structuredArrayRow').first().getByRole('textbox').nth(1)).toHaveValue('4')
  await list.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(list).toHaveAttribute('data-count', '3')
  const pair = list.locator('.structuredArrayRow').last().getByRole('textbox')
  await pair.nth(0).fill('4321')
  await pair.nth(1).fill('3')
  await field(page, 'materials_extra').getByRole('textbox').fill('1')
  const saved = await download(page, profile)
  expect(saved.container).toBe(source.container)
  expect(saved.crcProfile).toBe(source.crcProfile)
  expect(saved.rows).toEqual(
    change(source.rows, '1', {
      materials: [
        [1864, 4],
        [1869, 2],
        [4321, 3],
      ],
      materials_extra: 1,
    }),
  )
})

test('CharGrp: fixed record and hair counts; edit appearance and variable sound list', async ({ page }) => {
  const profile = 'chargrp'
  const file = 'chargrp.dat'
  const source = await original(file, profile)
  await open(page, file)
  await select(page, '1', 17)
  await disabledOrAbsent(dictionary(page).getByRole('button', { name: 'Добавить', exact: true }))
  await disabledOrAbsent(inspector(page).getByRole('button', { name: 'Дублировать', exact: true }))
  await disabledOrAbsent(inspector(page).getByRole('button', { name: 'Удалить', exact: true }))
  await tab(page, 'Внешний вид')
  const hair = array(page, 'hair_tab')
  await expect(hair).toHaveAttribute('data-count', '300')
  await disabledOrAbsent(hair.getByRole('button', { name: 'Элемент', exact: true }))
  await disabledOrAbsent(hair.getByRole('button', { name: 'Удалить элемент 1', exact: true }))
  await hair.locator('.structuredArrayRow').first().getByRole('textbox').fill('Fighter.TestHair')
  await tab(page, 'Звуки')
  const sounds = array(page, 'snd_att')
  const previous = source.rows[0].values.snd_att as string[]
  await expect(sounds).toHaveAttribute('data-count', String(previous.length))
  await sounds.getByRole('button', { name: 'Элемент', exact: true }).click()
  await sounds.locator('.structuredArrayRow').last().getByRole('textbox').fill('Test.AttackSound')
  const saved = await download(page, profile)
  expect(saved.container).toBe(source.container)
  expect(saved.crcProfile).toBe(source.crcProfile)
  expect(saved.rows).toEqual(
    change(source.rows, '1', {
      hair_tab: ['Fighter.TestHair', ...(source.rows[0].values.hair_tab as string[]).slice(1)],
      snd_att: [...previous, 'Test.AttackSound'],
    }),
  )
})

test('etcitemgrp: fixed icon array and independently counted texture resource list', async ({ page }) => {
  test.setTimeout(120000)
  const profile = 'etcitemgrp'
  const file = 'etcitemgrp.dat'
  const source = await original(file, profile)
  await open(page, file)
  await select(page, '17', 12899)
  await tab(page, 'Ресурсы')
  const icons = array(page, 'icon')
  await expect(icons).toHaveAttribute('data-count', '5')
  await disabledOrAbsent(icons.getByRole('button', { name: 'Элемент', exact: true }))
  await icons.locator('.structuredArrayRow').first().getByRole('textbox').fill('icon.Test')
  const textures = array(page, 'mesh_tex_pair_tex')
  const values = source.rows.find((row) => row.id === '17')!.values
  const oldTextures = values.mesh_tex_pair_tex as string[]
  await expect(textures).toHaveAttribute('data-count', String(oldTextures.length))
  await textures.getByRole('button', { name: 'Элемент', exact: true }).click()
  await textures.locator('.structuredArrayRow').last().getByRole('textbox').fill('Test.Texture')
  const saved = await download(page, profile)
  expect(saved.container).toBe(source.container)
  expect(saved.crcProfile).toBe(source.crcProfile)
  expect(saved.rows).toEqual(
    change(source.rows, '17', {
      icon: ['icon.Test', ...(values.icon as string[]).slice(1)],
      mesh_tex_pair_tex: [...oldTextures, 'Test.Texture'],
    }),
  )
})

test('AdditionalItemgrp: raw UINT field edit preserves all other bytes and original CRC', async ({
  page,
}) => {
  test.setTimeout(120000)
  const profile = 'additionalitemgrp'
  const file = 'AdditionalItemgrp.dat'
  const source = await original(file, profile)
  await open(page, file)
  await select(page, '17', 19194)
  await tab(page, 'Параметры')
  await expect(field(page, 'word_13').getByRole('textbox')).toHaveValue('4294967295')
  await field(page, 'word_13').getByRole('textbox').fill('123456789')
  const saved = await download(page, profile)
  const expected = Buffer.from(source.payload)
  expected.writeUInt32LE(123456789, 4 + 13 * 4)
  expect(saved.container).toBe(source.container)
  expect(saved.crcProfile).toBe(source.crcProfile)
  expect(Buffer.from(saved.payload)).toEqual(expected)
  expect(saved.rows).toEqual(change(source.rows, '17', { word_13: 123456789 }))
})
