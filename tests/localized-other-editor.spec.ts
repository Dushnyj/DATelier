import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable } from '../src/structuredTable.ts'
import { readTextTable } from '../src/textTable.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inspector = (page: Page) => page.locator('.structuredInspector')
const field = (page: Page, key: string) => inspector(page).locator(`[data-field="${key}"]`)

async function open(page: Page, name: string) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
}

async function download(page: Page) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 15000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  return decodeGamekit413WithProfile(await readFile(await file.path()))
}

for (const locale of ['e', 'ru']) {
  test(`obscene-${locale}: populate an empty original and reopen its encrypted export`, async ({
    page,
  }) => {
    await open(page, `obscene-${locale}.dat`)
    const list = page.locator('.textDictionary')
    await expect(list.getByRole('heading', { name: 'Нет записей' })).toBeVisible()
    await expect(list.getByRole('option')).toHaveCount(0)
    await list.getByRole('button', { name: 'Добавить запись', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('ID', { exact: true }).fill('42')
    await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
    const editor = page.locator('.textInspector')
    await expect(editor.getByRole('heading', { name: 'Запись', exact: true })).toBeVisible()
    const word = locale === 'ru' ? 'Проверка' : 'custom_word'
    await editor.getByRole('textbox').fill(word)
    await expect(list.getByRole('option', { selected: true })).toContainText(word)
    const saved = await download(page)
    expect(saved.crcProfile).toBe('Lineage2Ver413')
    expect(readTextTable(saved.payload, t)).toEqual([
      { id: 42, text: word, mode: locale === 'ru' ? 'u' : 'a', terminated: true },
    ])
  })

  test(`variationeffectgrp-${locale}: five-part key search selects only the correct effect; export preserves other rows`, async ({
    page,
  }) => {
    const name = `variationeffectgrp-${locale}.dat`
    const original = await decodeGamekit413WithProfile(await readFile('public/originals/' + name))
    const rows = readStructuredTable(original.payload, 'variationeffectgrp', t)
    const target = rows.at(-1)!
    expect(target.id).toBe('4:4:16:50:10')
    await open(page, name)
    const list = page.locator('.structuredDictionary')
    await expect(list.getByRole('option', { selected: true })).toHaveAttribute('aria-setsize', '352')
    await list.locator('#list-query').fill(target.id)
    const choice = list.locator(`[data-record-key="${target.id}"]`)
    await expect(list.getByRole('option')).toHaveCount(1)
    await choice.click()
    await expect(choice).toHaveAttribute('aria-selected', 'true')
    expect(await choice.locator('.keyColumn').allTextContents()).toEqual(['4', '4', '16', '50', '10'])
    await expect(field(page, 'effect').getByRole('textbox')).toHaveValue(String(target.values.effect))
    await field(page, 'effect').getByRole('textbox').fill('GamekitEffect.datelier_test')
    await field(page, 'attribute').getByRole('textbox').fill('Проверено')
    const saved = await download(page)
    expect(saved.crcProfile).toBe('Lineage2Ver413')
    expect(readStructuredTable(saved.payload, 'variationeffectgrp', t)).toEqual(
      rows.map((row) =>
        row.id === target.id
          ? {
              ...row,
              values: {
                ...row.values,
                effect: 'GamekitEffect.datelier_test',
                attribute: { text: 'Проверено', mode: 'u', terminated: true },
              },
            }
          : row,
      ),
    )
  })
}

test('creditgrp: edit exact resource and number fields; preserve all other credits', async ({ page }) => {
  const name = 'creditgrp-e.dat'
  const original = await decodeGamekit413WithProfile(await readFile('public/originals/' + name))
  const rows = readStructuredTable(original.payload, 'creditgrp', t)
  await open(page, name)
  await expect(
    page.locator('.structuredDictionary').getByRole('option', { selected: true }),
  ).toHaveAttribute('aria-setsize', '66')
  await expect(field(page, 'html').getByRole('textbox')).toHaveValue('credit_ceo.htm')
  await expect(field(page, 'image').getByRole('textbox')).toHaveValue('L2UI_CT1.Slideshow_DF_Credit_01')
  await field(page, 'html').getByRole('textbox').fill('credit_test.htm')
  await field(page, 'image').getByRole('textbox').fill('L2UI_CT1.DATelierTest')
  await field(page, 'time').getByRole('textbox').fill('20')
  await field(page, 'align').getByRole('textbox').fill('7')
  const saved = await download(page)
  expect(saved.crcProfile).toBe('Lineage2Ver413')
  expect(readStructuredTable(saved.payload, 'creditgrp', t)).toEqual(
    rows.map((row, i) =>
      i
        ? row
        : {
            ...row,
            values: {
              ...row.values,
              html: { text: 'credit_test.htm', mode: 'a', terminated: true },
              image: { text: 'L2UI_CT1.DATelierTest', mode: 'a', terminated: true },
              time: 20,
              align: 7,
            },
          },
    ),
  )
})
