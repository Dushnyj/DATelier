import { test, expect, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable, structuredText } from '../src/structuredTable.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
const field = (page: Page, key: string) => editor(page).locator('[data-field="' + key + '"]')
async function original(profile: StructuredProfileId, locale: string) {
  const name = profile + '-' + locale + '.dat'
  const { payload, crcProfile } = await decodeGamekit413WithProfile(
    await readFile('public/originals/' + name),
  )
  return { rows: readStructuredTable(payload, profile, t), crcProfile }
}
async function library(page: Page, name: string) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
}
async function open(page: Page, name: string) {
  await library(page, name)
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
  await editor(page).waitFor()
}
async function download(page: Page) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 15000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  return {
    name: file.suggestedFilename(),
    ...(await decodeGamekit413WithProfile(await readFile(await file.path()))),
  }
}
async function select(page: Page, id: string) {
  await table(page).locator('#list-query').fill(id)
  await table(page)
    .locator('[data-record-key="' + id + '"]')
    .click()
}

const fixtures = [
  ['castlename', 83],
  ['servername', 131],
  ['staticobject', 1363],
  ['productname', 1074],
  ['hennagrp', 216],
  ['symbolname', 13],
] as const
for (const [profile, count] of fixtures)
  for (const lang of ['e', 'ru']) {
    const name = profile + '-' + lang + '.dat'
    test(
      name + ' opens in the common structured editor with exact identity and summary',
      async ({ page }) => {
        test.skip(!existsSync('public/originals/' + name), 'Original assets are not included.')
        const { rows } = await original(profile, lang)
        const schema = getStructuredProfile(profile)
        await open(page, name)
        await expect(table(page).getByRole('option').first()).toHaveAttribute('aria-setsize', String(count))
        await expect(table(page).getByRole('option', { selected: true })).toHaveAttribute(
          'data-record-key',
          rows[0].id,
        )
        const summary = field(page, schema.summaryField)
        await expect(summary.locator('textarea')).toHaveValue(
          structuredText(rows[0].values[schema.summaryField]).replace(/\r\n?/g, '\n'),
        )
        const summaryKind = schema.fields.find((f) => f.key === schema.summaryField)?.kind
        if (summaryKind === 'unicode')
          await expect(summary.getByText('UTF-16LE', { exact: true })).toBeVisible()
        else await expect(summary.locator('summary')).toContainText('ASCF')
        if (schema.secondaryField) {
          const header = table(page).locator('.structuredRecord.head .secondary')
          await expect(header).toBeVisible()
        }
        if (profile === 'staticobject' || profile === 'productname') {
          const snapped = await table(page)
            .locator('.records')
            .evaluate((el) => {
              const rowHeight = parseFloat(getComputedStyle(el).getPropertyValue('--row-h'))
              return (
                el.scrollTop === el.scrollHeight - el.clientHeight ||
                Math.abs(el.scrollTop % rowHeight) < 0.1
              )
            })
          expect(snapped).toBe(true)
        }
        await expect(page.locator('.preview')).toHaveCount(0)
      },
    )
  }

test('CastleName preserves all raw territory resources and original CRC; identical locales compare without phantom changes', async ({
  page,
}) => {
  test.skip(!existsSync('public/originals/castlename-ru.dat'), 'Original assets are not included.')
  const base = (await original('castlename', 'ru')).rows
  const index = base.findIndex((r) => r.id === '81')
  const before = base[index]
  await open(page, 'castlename-ru.dat')
  await button(page, 'Сравнить').click()
  await page.getByRole('combobox', { name: 'Источник сравнения' }).selectOption('catalog:castlename-e.dat')
  await expect(page.getByText('Выбранные поля совпадают', { exact: true })).toBeVisible()
  await button(page, 'Редактор').click()
  await select(page, '81')
  await expect(field(page, 'castle_name').locator('textarea')).toHaveValue('Gludio Territory')
  await expect(field(page, 'location').locator('textarea')).toHaveValue('Gludio')
  await editor(page).getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(field(page, 'nbr').locator('input')).toHaveValue('53')
  await expect(field(page, 'tag').locator('input')).toHaveValue('1')
  await expect(field(page, 'extra1').locator('textarea')).toHaveValue(
    'patch.Clan_DF_territorywaricon_gludio',
  )
  const newResource = 'patch.New_territory_icon'
  await field(page, 'extra1').locator('textarea').fill(newResource)
  const file = await download(page)
  expect(file.crcProfile).toBe('Lineage2Ver413')
  const actual = readStructuredTable(file.payload, 'castlename', t)
  const values = { ...before.values, extra1: { text: newResource, mode: 'a' as const, terminated: true } }
  expect(actual).toEqual(base.map((r, i) => (i === index ? { ...r, values } : r)))
})

test('new CastleName records and duplicates suggest fresh nbr without changing previous values', async ({
  page,
}) => {
  await library(page, 'castlename-e.dat')
  await button(page, 'Новый документ').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Создать' }).click()
  async function add(id: string) {
    await table(page).locator('.toolbar').getByRole('button', { name: 'Добавить', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('ID', { exact: true }).fill(id)
    await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  }
  await add('3')
  await field(page, 'castle_name').locator('textarea').fill('First Castle')
  await editor(page).getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(field(page, 'nbr').locator('input')).toHaveValue('0')
  await expect(field(page, 'tag').locator('input')).toHaveValue('1')
  await editor(page).getByRole('button', { name: 'Дублировать', exact: true }).click()
  await page.getByRole('dialog').getByLabel('ID', { exact: true }).fill('5')
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(field(page, 'nbr').locator('input')).toHaveValue('1')
  await add('4')
  await expect(field(page, 'nbr').locator('input')).toHaveValue('2')
  const file = await download(page)
  expect(file.crcProfile).toBe('Lineage2Ver413')
  const rows = readStructuredTable(file.payload, 'castlename', t)
  expect(rows.map((r) => [r.id, r.values.nbr, r.values.tag])).toEqual([
    ['3', 0, 1],
    ['5', 1, 1],
    ['4', 2, 1],
  ])
  expect(structuredText(rows[1].values.castle_name)).toBe('First Castle')
})

test('StaticObject comparison transfers actual EN Unicode by ID without changing the legacy CRC profile', async ({
  page,
}) => {
  test.skip(!existsSync('public/originals/staticobject-ru.dat'), 'Original assets are not included.')
  const left = (await original('staticobject', 'ru')).rows
  const right = (await original('staticobject', 'e')).rows
  const donor = right.find((r) => r.id === '17220001')!
  await open(page, 'staticobject-ru.dat')
  await button(page, 'Сравнить').click()
  const source = page.getByRole('combobox', { name: 'Источник сравнения' })
  expect(await source.locator('option').allTextContents()).toEqual(
    expect.arrayContaining([
      expect.stringContaining('staticobject-e.dat'),
      expect.stringContaining('staticobject-ru.dat'),
    ]),
  )
  expect(await source.locator('option').allTextContents()).not.toEqual(
    expect.arrayContaining([expect.stringContaining('castlename')]),
  )
  await source.selectOption('catalog:staticobject-e.dat')
  await page.locator('#list-query').fill('17220001')
  const row = page.locator('.compare-row[data-id="17220001"]')
  await expect(row).toBeVisible()
  await row.locator('[data-side="base"]').click()
  const detail = page.getByRole('dialog')
  await expect(detail.locator('[data-field="name"] [data-side="base"]')).toContainText('Дверь Зала Клана')
  await expect(detail.locator('[data-field="name"] [data-side="other"]')).toContainText('Clan Hall Door')
  await page.keyboard.press('Escape')
  await row.getByRole('checkbox').check()
  await button(page, 'Перенести (1)').click()
  await button(page, 'Применить').click()
  await expect(row).toHaveCount(0)
  await button(page, 'Редактор').click()
  await expect(field(page, 'name').locator('textarea')).toHaveValue('Clan Hall Door')
  const file = await download(page)
  expect(file.crcProfile).toBe('Lineage2Ver413')
  expect(readStructuredTable(file.payload, 'staticobject', t)).toEqual(
    left.map((r) => (r.id === donor.id ? donor : r)),
  )
})

test('ServerName creates a zero server ID using the declared key, independent tag and correct CRC', async ({
  page,
}) => {
  await library(page, 'servername-ru.dat')
  await button(page, 'Новый документ').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Создать' }).click()
  await table(page).locator('.toolbar').getByRole('button', { name: 'Добавить', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('ID сервера', { exact: true }).fill('0')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await field(page, 'server_name').locator('textarea').fill('Новый сервер')
  await field(page, 'server_desc').locator('textarea').fill('Описание сервера')
  await editor(page).getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(field(page, 'tag').locator('input')).toHaveValue('1')
  const file = await download(page)
  expect(file.crcProfile).toBe('GamekitData413')
  const rows = readStructuredTable(file.payload, 'servername', t)
  expect(rows).toEqual([
    {
      id: '0',
      values: {
        server_id: 0,
        tag: 1,
        server_name: { text: 'Новый сервер', mode: 'u', terminated: true },
        server_desc: { text: 'Описание сервера', mode: 'u', terminated: true },
      },
    },
  ])
})
