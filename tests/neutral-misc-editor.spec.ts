import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable } from '../src/structuredTable.ts'
import type { StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const table = (page: Page) => page.locator('.structuredDictionary')
const inspector = (page: Page) => page.locator('.structuredInspector')
const field = (page: Page, key: string) => inspector(page).locator(`[data-field="${key}"]`)
const selected = (page: Page) => table(page).getByRole('option', { selected: true })

async function open(page: Page, name: string) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
  await expect(inspector(page)).toBeVisible()
}

async function original(name: string, profile: StructuredProfileId) {
  const { payload, crcProfile } = await decodeGamekit413WithProfile(
    await readFile('public/originals/' + name),
  )
  return { rows: readStructuredTable(payload, profile, t), crcProfile }
}

async function download(page: Page, profile: StructuredProfileId, crcProfile: string) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 15000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  const { payload, crcProfile: crc } = await decodeGamekit413WithProfile(await readFile(await file.path()))
  expect(crc).toBe(crcProfile)
  return readStructuredTable(payload, profile, t)
}

test('LogonGrp: eight uncounted position records, fixed ordering and accurate FLOAT32 export', async ({
  page,
}) => {
  const profile = 'logongrp'
  const source = await original(profile + '.dat', profile)
  await open(page, profile + '.dat')
  await expect(selected(page)).toHaveAttribute('aria-setsize', '8')
  await expect(selected(page)).toHaveAttribute('data-record-key', '1')
  await expect(table(page).getByRole('button', { name: 'Добавить', exact: true })).toBeHidden()
  await expect(inspector(page).getByRole('button', { name: 'Дублировать', exact: true })).toBeHidden()
  await expect(inspector(page).getByRole('button', { name: 'Удалить', exact: true })).toBeHidden()
  await expect(field(page, 'ordinal')).toHaveCount(0)
  await table(page).locator('[data-record-key="8"]').click()
  const hex = field(page, 'x').locator('.structuredFloatHex')
  await hex.fill('80000000')
  await hex.press('Enter')
  expect(await download(page, profile, source.crcProfile)).toEqual(
    source.rows.map((r) => (r.id === '8' ? { ...r, values: { ...r.values, x: { bits: 0x80000000 } } } : r)),
  )
})

test('TransformData: select duplicate numeric IDs by full three-part key and edit only that row', async ({
  page,
}) => {
  const profile = 'transformdata'
  const source = await original(profile + '.dat', profile)
  const key = '20001:1:138'
  await open(page, profile + '.dat')
  await expect(selected(page)).toHaveAttribute('aria-setsize', '368')
  await table(page).locator('#list-query').fill(key)
  await expect(table(page).getByRole('option')).toHaveCount(1)
  await table(page).locator(`[data-record-key="${key}"]`).click()
  await expect(selected(page)).toHaveAttribute('data-record-key', key)
  await expect(selected(page).locator('.keyColumn')).toHaveText(['20001', '1', '138'])
  await field(page, 'str2').getByRole('textbox').fill('GamekitEffect.datelier_test')
  expect(await download(page, profile, source.crcProfile)).toEqual(
    source.rows.map((r) =>
      r.id === key ? { ...r, values: { ...r.values, str2: 'GamekitEffect.datelier_test' } } : r,
    ),
  )
})

test('MantleException: typed UINT/ASCF tuple list appends one mesh and retains all original pairs', async ({
  page,
}) => {
  const profile = 'mantleexception'
  const source = await original(profile + '.dat', profile)
  await open(page, profile + '.dat')
  await expect(selected(page)).toHaveAttribute('aria-setsize', '92')
  await table(page).locator('[data-record-key="9421"]').click()
  const entries = field(page, 'entries').locator('.structuredArray')
  await expect(entries).toHaveAttribute('data-count', '9')
  await entries.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(entries).toHaveAttribute('data-count', '10')
  const tuple = entries.locator('.structuredArrayRow[data-entry-index="9"]')
  await tuple.locator('[data-field="index"]').getByRole('textbox').fill('17')
  await tuple.locator('[data-field="resource"] textarea').fill('Тестовый ресурс')
  const expected = source.rows.map((r) => {
    if (r.id !== '9421') return r
    const list = r.values.entries
    if (!Array.isArray(list)) throw Error('Not a tuple list')
    return {
      ...r,
      values: {
        ...r.values,
        entries: [...list, [17, { text: 'Тестовый ресурс', mode: 'u', terminated: true }]],
      },
    }
  })
  expect(await download(page, profile, source.crcProfile)).toEqual(expected)
})

test('CharCreateGrp: fixed-length FLOAT/INT arrays edit exact bits without insertion or deletion', async ({
  page,
}) => {
  const profile = 'charcreategrp'
  const source = await original(profile + '.dat', profile)
  await open(page, profile + '.dat')
  await expect(selected(page)).toHaveAttribute('aria-setsize', '20')
  const flts = field(page, 'flts').locator('.structuredArray.fixedArray')
  const ints = field(page, 'ints').locator('.structuredArray.fixedArray')
  await expect(flts).toHaveAttribute('data-count', '4')
  await expect(ints).toHaveAttribute('data-count', '6')
  await expect(flts.getByRole('button', { name: 'Элемент', exact: true })).toHaveCount(0)
  await expect(ints.getByRole('button', { name: 'Удалить элемент 1', exact: true })).toHaveCount(0)
  const hex = flts.locator('.structuredArrayRow[data-entry-index="0"] .structuredFloatHex')
  await hex.fill('7FC12345')
  await hex.press('Enter')
  await ints.locator('.structuredArrayRow[data-entry-index="0"]').getByRole('textbox').fill('-45')
  const expected = source.rows.map((r) => {
    if (r.id !== '1') return r
    const flts = r.values.flts,
      ints = r.values.ints
    if (!Array.isArray(flts) || !Array.isArray(ints)) throw Error('Not a fixed array')
    return {
      ...r,
      values: { ...r.values, flts: [0x7fc12345, ...flts.slice(1)], ints: [-45, ...ints.slice(1)] },
    }
  })
  expect(await download(page, profile, source.crcProfile)).toEqual(expected)
})
