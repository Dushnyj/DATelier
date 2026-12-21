import { test, expect, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { floatToBits, formatFloat32, readStructuredTable, structuredText } from '../src/structuredTable.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
const field = (page: Page, key: string) => editor(page).locator('[data-field="' + key + '"]')
const record = (page: Page, key: string) => table(page).locator('[data-record-key="' + key + '"]')

async function original(profile: StructuredProfileId, locale: string) {
  const name = profile + '-' + locale + '.dat'
  const { payload, crcProfile } = await decodeGamekit413WithProfile(
    await readFile('public/originals/' + name),
  )
  return { rows: readStructuredTable(payload, profile, t), crcProfile }
}

async function open(page: Page, name: string) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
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
  return decodeGamekit413WithProfile(await readFile(await file.path()))
}

const fixtures = [
  ['huntingzone', 290],
  ['raiddata', 274],
  ['actionname', 203],
  ['commandname', 174],
] as const

for (const [profile, count] of fixtures)
  for (const lang of ['e', 'ru']) {
    const name = profile + '-' + lang + '.dat'
    test(name + ': opens with exact record count and editable values', async ({ page }) => {
      test.skip(!existsSync('public/originals/' + name), 'Original assets are not included.')
      const { rows } = await original(profile, lang)
      const schema = getStructuredProfile(profile)
      await open(page, name)
      const selected = table(page).getByRole('option', { selected: true })
      await expect(selected).toHaveAttribute('aria-setsize', String(count))
      await expect(selected).toHaveAttribute('data-record-key', rows[0].id)
      const expected = structuredText(rows[0].values[schema.summaryField]).replace(/\r\n?/g, '\n')
      await expect(field(page, schema.summaryField).locator('textarea')).toHaveValue(expected)
      for (const key of schema.listKeyFields ?? schema.keyFields)
        await expect(
          selected
            .locator('.keyColumn')
            .filter({ hasText: structuredText(rows[0].values[key]) })
            .first(),
        ).toBeVisible()
      if (profile === 'huntingzone' || profile === 'raiddata')
        await expect(editor(page).locator('.structuredCoordinates .structuredFloat')).toHaveCount(3)
      if (profile === 'actionname') {
        await expect(field(page, 'c')).toHaveCount(0)
        await editor(page).getByRole('button', { name: 'Категории', exact: true }).click()
        await expect(field(page, 'c').locator('.structuredArray')).toHaveAttribute(
          'data-count',
          String((rows[0].values.c as number[]).length),
        )
      }
      await expect(page.locator('.preview')).toHaveCount(0)
    })
  }

test('Float32 drafts preserve bits, negative zero and NaN payload through DAT export', async ({ page }) => {
  test.skip(!existsSync('public/originals/huntingzone-e.dat'), 'Original assets are not included.')
  const base = await original('huntingzone', 'e')
  await open(page, 'huntingzone-e.dat')
  const x = field(page, 'loc_x')
  const decimal = x.locator('.structuredFloatDecimal')
  const hex = x.locator('.structuredFloatHex')
  await expect(decimal).toHaveValue(formatFloat32(base.rows[0].values.loc_x as { bits: number }))
  await decimal.fill('-123.125')
  await decimal.press('Enter')
  await expect(hex).toHaveValue(floatToBits(-123.125).toString(16).padStart(8, '0').toUpperCase())
  await decimal.fill('1e1000')
  await expect(decimal).toHaveAttribute('aria-invalid', 'true')
  await decimal.press('Enter')
  await expect(decimal).toHaveValue('1e1000')
  await decimal.press('Escape')
  await expect(decimal).toHaveValue('-123.125')
  await decimal.fill('-0')
  await decimal.press('Enter')
  await expect(hex).toHaveValue('80000000')
  await field(page, 'loc_y').locator('.structuredFloatHex').fill('7FA01234')
  await field(page, 'loc_y').locator('.structuredFloatHex').press('Enter')
  await expect(field(page, 'loc_y').locator('.structuredFloatDecimal')).toHaveValue('NaN')
  // Viewing a NaN as decimal cannot canonicalize its original payload.
  await field(page, 'loc_y').locator('.structuredFloatDecimal').focus()
  await field(page, 'loc_z').locator('.structuredFloatDecimal').focus()
  await expect(field(page, 'loc_y').locator('.structuredFloatHex')).toHaveValue('7FA01234')
  await field(page, 'loc_z').locator('.structuredFloatDecimal').fill('1,5')
  await field(page, 'loc_z').locator('.structuredFloatDecimal').press('Enter')
  await expect(field(page, 'loc_z').locator('.structuredFloatHex')).toHaveValue('3FC00000')
  const file = await download(page)
  expect(file.crcProfile).toBe(base.crcProfile)
  const expected = base.rows.map((row, i) =>
    i === 0
      ? {
          ...row,
          values: {
            ...row.values,
            loc_x: { bits: 0x80000000 },
            loc_y: { bits: 0x7fa01234 },
            loc_z: { bits: 0x3fc00000 },
          },
        }
      : row,
  )
  expect(readStructuredTable(file.payload, 'huntingzone', t)).toEqual(expected)
})

test('ActionName edits signed counted category list without touching other records', async ({ page }) => {
  test.skip(!existsSync('public/originals/actionname-e.dat'), 'Original assets are not included.')
  const base = await original('actionname', 'e')
  const recordToEdit = base.rows.reduce((longest, row) =>
    (row.values.c as number[]).length > (longest.values.c as number[]).length ? row : longest,
  )
  const originalList = recordToEdit.values.c as number[]
  expect(originalList).toHaveLength(821)
  await open(page, 'actionname-e.dat')
  await table(page).locator('#list-query').fill(recordToEdit.id)
  await record(page, recordToEdit.id).click()
  await editor(page).getByRole('button', { name: 'Категории', exact: true }).click()
  const array = field(page, 'c').locator('.structuredArray')
  const inputs = array.locator('.structuredArrayRow input')
  await expect(array).toHaveAttribute('data-count', String(originalList.length))
  await expect(inputs).toHaveCount(24)
  await array.getByRole('button', { name: 'Следующие элементы', exact: true }).click()
  await expect(array.getByRole('button', { name: 'Удалить элемент 25', exact: true })).toBeVisible()
  await expect(inputs).toHaveCount(24)
  await array.getByRole('button', { name: 'Предыдущие элементы', exact: true }).click()
  await expect(array.getByRole('button', { name: 'Удалить элемент 1', exact: true })).toBeVisible()
  await array.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(array).toHaveAttribute('data-count', String(originalList.length + 1))
  await inputs.last().fill('-2147483648')
  await expect(inputs.last()).toHaveValue('-2147483648')
  await inputs.last().fill('2147483648')
  await expect(inputs.last()).toHaveAttribute('aria-invalid', 'true')
  // Blurring invalid INT32 leaves the last committed element intact.
  await array.locator('.structuredArrayHead button').focus()
  await expect(inputs.last()).toHaveValue('-2147483648')
  await array.getByRole('button', { name: 'Элемент', exact: true }).click()
  await inputs.last().fill('2147483647')
  await array
    .getByRole('button', { name: 'Удалить элемент ' + (originalList.length + 2), exact: true })
    .click()
  await expect(array).toHaveAttribute('data-count', String(originalList.length + 1))
  const file = await download(page)
  expect(file.crcProfile).toBe(base.crcProfile)
  expect(readStructuredTable(file.payload, 'actionname', t)).toEqual(
    base.rows.map((row) =>
      row.id === recordToEdit.id
        ? { ...row, values: { ...row.values, c: [...originalList, -2147483648] } }
        : row,
    ),
  )
})

test('CommandName lists aliases sharing numeric keys and applies one collision-checked rename', async ({
  page,
}) => {
  test.skip(!existsSync('public/originals/commandname-e.dat'), 'Original assets are not included.')
  const base = await original('commandname', 'e')
  await open(page, 'commandname-e.dat')
  const numberColumn = table(page).locator('.structuredRecord.head .keyColumn')
  await expect(numberColumn).toHaveText('Номер')
  expect(await numberColumn.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const query = table(page).locator('#list-query')
  await query.fill('8:9')
  await expect(record(page, '@a')).toBeVisible()
  await expect(record(page, '@attack')).toBeVisible()
  await expect(record(page, '@a').locator('.keyColumn')).toHaveText(['8', '9'])
  await expect(record(page, '@attack').locator('.keyColumn')).toHaveText(['8', '9'])
  await query.fill('/attack')
  await record(page, '@attack').click()
  const alias = field(page, 'name').locator('textarea')
  await alias.fill('a')
  await expect(alias).toHaveAttribute('aria-invalid', 'true')
  await expect(field(page, 'name').getByRole('button', { name: 'Применить имя' })).toBeDisabled()
  await alias.fill('')
  await expect(alias).toHaveAttribute('aria-invalid', 'true')
  await alias.fill('attack_custom')
  await expect(table(page).getByRole('option', { selected: true })).toHaveAttribute(
    'data-record-key',
    '@attack',
  )
  await field(page, 'name').getByRole('button', { name: 'Применить имя' }).click()
  await expect(table(page).getByRole('option', { selected: true })).toHaveAttribute(
    'data-record-key',
    '@attack_custom',
  )
  await expect(alias).toHaveValue('attack_custom')
  await expect(editor(page).locator('.idTag')).toContainText('attack_custom')
  await expect(editor(page).locator('.idTag')).not.toContainText('@')
  const file = await download(page)
  expect(file.crcProfile).toBe(base.crcProfile)
  const actual = readStructuredTable(file.payload, 'commandname', t)
  expect(actual).toEqual(
    base.rows.map((row) =>
      row.id === '@attack'
        ? {
            id: '@attack_custom',
            values: { ...row.values, name: { text: 'attack_custom', mode: 'a', terminated: true } },
          }
        : row,
    ),
  )
})
