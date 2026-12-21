import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile, encodeGamekit413 } from '../src/gamekit413.ts'
import {
  createStructuredRow,
  readStructuredTable,
  writeStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const compareRow = (page: Page, id: string) => page.locator(`.compare-row[data-id="${id}"]`)
const command = (name: string, id: number, nbr: number) => {
  const row = createStructuredRow('commandname', [name])
  row.values.id = id
  row.values.nbr = nbr
  return row
}
async function fixture(profile: StructuredProfileId, locale: string, rows: StructuredRow[]) {
  return {
    name: profile + '-' + locale + '.dat',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(
      await encodeGamekit413(
        writeStructuredTable(rows, profile, t),
        getStructuredProfile(profile).crcProfile,
      ),
    ),
  }
}
async function chooseFile(page: Page, label: string, file: Awaited<ReturnType<typeof fixture>>) {
  const chooser = page.waitForEvent('filechooser')
  await button(page, label).click()
  await (await chooser).setFiles(file)
}
async function downloadedRows(page: Page, profile: StructuredProfileId) {
  await button(page, 'Редактор').click()
  await button(page, 'Скачать').click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const download = page.waitForEvent('download', { timeout: 15000 })
  await modal.getByRole('button', { name: 'Скачать', exact: true }).click()
  const bytes = await readFile(await (await download).path())
  const decoded = await decodeGamekit413WithProfile(bytes)
  expect(decoded.crcProfile).toBe(getStructuredProfile(profile).crcProfile)
  return readStructuredTable(decoded.payload, profile, t)
}

test('CommandName compares exact aliases, exposes duplicate numeric routing values separately and transfers the selected alias only', async ({
  page,
}) => {
  await page.goto('./')
  const a = command('a', 8, 9)
  const attack = command('attack', 8, 9)
  const old = command('old', 8, 9)
  const changed = command('attack', 50, 51)
  changed.values.name = { text: 'attack', mode: 'u', terminated: false }
  const renamed = command('new', 8, 9)
  await chooseFile(page, 'Открыть файл', await fixture('commandname', 'e', [a, attack, old]))
  await button(page, 'Сравнить').click()
  await expect(page.getByText(/по точному имени команды/)).toBeVisible()
  await chooseFile(page, 'Открыть второй файл', await fixture('commandname', 'e', [changed, a, renamed]))
  await expect(page.locator('.compare-list-head .compare-id-column')).toHaveText('Команда')
  await expect(compareRow(page, '@a')).toHaveCount(0)
  const row = compareRow(page, '@attack')
  await expect(row.locator('.compare-id-column')).toHaveText('attack')
  await expect(row.locator('[data-side="base"]')).toContainText('ID: 8')
  await expect(row.locator('[data-side="base"]')).toContainText('№: 9')
  await expect(row.locator('[data-side="other"]')).toContainText('ID: 50')
  await expect(compareRow(page, '@old').getByRole('checkbox')).toBeDisabled()
  await expect(compareRow(page, '@new')).toContainText('Только в источнике')
  await page.locator('#list-query').fill('/attack')
  await expect(page.locator('.compare-row')).toHaveCount(1)
  await row.locator('.compare-id-column button').click()
  const detail = page.getByRole('dialog', { name: 'Различия · команда attack' })
  await expect(detail.locator('[data-field="name"] [data-side="other"]')).toContainText('UTF-16LE')
  await expect(detail.locator('[data-field="id"] [data-side="other"]')).toContainText('50')
  await page.keyboard.press('Escape')
  await row.getByRole('checkbox', { name: 'Команда attack' }).check()
  await button(page, 'Перенести (1)').click()
  await expect(page.getByRole('dialog')).toContainText('точному имени')
  await button(page, 'Применить').click()
  await expect(row).toHaveCount(0)
  await button(page, 'Отменить (Ctrl+Z)').click()
  await expect(row).toBeVisible()
  await button(page, 'Повторить (Ctrl+Y)').click()
  await expect(row).toHaveCount(0)
  expect(await downloadedRows(page, 'commandname')).toEqual([a, changed, old])
})

test('World coordinate comparison exposes exact FLOAT32 raw bits and transfers positions independently of description fields', async ({
  page,
}) => {
  await page.goto('./')
  const profile = 'huntingzone'
  const a = createStructuredRow(profile, [1])
  const b = createStructuredRow(profile, [1])
  a.values.name = { text: 'Base', mode: 'a', terminated: true }
  b.values.name = { text: 'Donor', mode: 'a', terminated: true }
  a.values.loc_x = { bits: 0 }
  b.values.loc_x = { bits: 0x80000000 }
  a.values.loc_y = { bits: 0x7fc00001 }
  b.values.loc_y = { bits: 0x7fc00002 }
  a.values.loc_z = { bits: 0x3fc00000 }
  b.values.loc_z = { bits: 0xbfc00000 }
  await chooseFile(page, 'Открыть файл', await fixture(profile, 'e', [a]))
  await button(page, 'Сравнить').click()
  await chooseFile(page, 'Открыть второй файл', await fixture(profile, 'e', [b]))
  const row = compareRow(page, '1')
  await expect(row.getByRole('button', { name: 'Координаты · #1' })).toBeVisible()
  // Keep only the coordinate group, proving an unrelated changed name cannot be copied.
  const filters = page.getByRole('group', { name: 'Группы сравнения и переноса' })
  for (const filter of await filters.getByRole('button').all()) {
    if ((await filter.innerText()).trim() !== 'Координаты') await filter.click()
  }
  await row.getByRole('button', { name: 'Координаты · #1' }).click()
  const detail = page.getByRole('dialog')
  await expect(detail.locator('[data-field="loc_x"] [data-side="other"]')).toContainText('0x80000000')
  await expect(detail.locator('[data-field="loc_y"] [data-side="base"]')).toContainText('0x7FC00001')
  await expect(detail.locator('[data-field="loc_y"] [data-side="other"]')).toContainText('0x7FC00002')
  await expect(detail.locator('[data-field="loc_z"] [data-side="other"]')).toContainText('-1.5')
  expect(await detail.locator('[data-field="name"]').count()).toBe(0)
  await page.keyboard.press('Escape')
  await row.getByRole('checkbox').check()
  await button(page, 'Перенести (1)').click()
  await expect(page.getByRole('dialog')).toContainText('Координаты')
  await button(page, 'Применить').click()
  await expect(row).toHaveCount(0)
  expect(await downloadedRows(page, profile)).toEqual([
    {
      ...a,
      values: { ...a.values, loc_x: b.values.loc_x, loc_y: b.values.loc_y, loc_z: b.values.loc_z },
    },
  ])
})
