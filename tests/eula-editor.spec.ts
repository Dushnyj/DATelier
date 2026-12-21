import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable, structuredText } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
const agreement = (page: Page) => editor(page).locator('[data-field="eula"] textarea')
const selected = (page: Page) => table(page).getByRole('option', { selected: true })

async function checkSingleton(page: Page) {
  await expect(table(page).getByRole('option')).toHaveCount(1)
  await expect(selected(page)).toHaveAttribute('aria-setsize', '1')
  await expect(selected(page)).toHaveAttribute('data-record-key', '1')
  await expect(table(page).getByRole('button', { name: 'Добавить', exact: true })).toBeHidden()
  await expect(editor(page).getByRole('button', { name: 'Дублировать', exact: true })).toBeHidden()
  await expect(editor(page).getByRole('button', { name: 'Удалить', exact: true })).toBeHidden()
  await expect(agreement(page)).toBeVisible()
}

async function selectCatalog(page: Page, name: string) {
  await page.goto('./')
  // Keep the actual initial EULA-e.dat spelling, not a case-insensitive
  // filesystem shortcut. This exercises the published asset URL as well.
  const item = page.locator('button.catalogGrid').filter({ hasText: name })
  await expect(item).toBeVisible()
  await item.click()
  await expect(page.getByText('Оригинал из каталога проверен')).toBeVisible()
}

async function downloadRows(page: Page) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 15000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  const { payload, crcProfile } = await decodeGamekit413WithProfile(await readFile(await file.path()))
  expect(crcProfile).toBe('GamekitData413')
  return readStructuredTable(payload, 'eula', t)
}

for (const name of ['EULA-e.dat', 'eula-ru.dat']) {
  test(
    name +
      ': singleton editor opens exact catalog asset, retains CRLF and exports only the edited agreement',
    async ({ page }) => {
      const { payload } = await decodeGamekit413WithProfile(await readFile('public/originals/' + name))
      const rows = readStructuredTable(payload, 'eula', t)
      const before = structuredText(rows[0].values.eula)
      const normalized = before.replace(/\r\n?/g, '\n')
      await selectCatalog(page, name)
      await button(page, 'Редактировать оригинал').click()
      await checkSingleton(page)
      await expect(agreement(page)).toHaveValue(normalized)
      const suffix = '\nПроверка DATelier\n'
      await agreement(page).fill(normalized + suffix)
      await expect(agreement(page)).toHaveValue(normalized + suffix)
      const output = await downloadRows(page)
      expect(output).toEqual([
        {
          id: '1',
          values: {
            ...rows[0].values,
            eula: { text: before + suffix.replaceAll('\n', '\r\n'), mode: 'u', terminated: true },
          },
        },
      ])
    },
  )
}

test('new EULA creates one editable agreement and cannot be added to, duplicated or deleted', async ({
  page,
}) => {
  await selectCatalog(page, 'eula-ru.dat')
  await button(page, 'Новый документ').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя файла')).toHaveValue('eula-ru.dat')
  await dialog.getByRole('button', { name: 'Создать', exact: true }).click()
  await checkSingleton(page)
  await expect(agreement(page)).toHaveValue('')
  await agreement(page).fill('Пользовательское соглашение')
  expect(await downloadRows(page)).toEqual([
    {
      id: '1',
      values: {
        eula: { text: 'Пользовательское соглашение', mode: 'u', terminated: true },
        fin1: { text: '\r\n', mode: 'a', terminated: true },
        fin2: { text: '\r\n', mode: 'a', terminated: true },
        fin3: { text: 'SafePackage', mode: 'a', terminated: true },
      },
    },
  ])
})

test('EULA comparison identifies the document and transfers the English agreement without adding records', async ({
  page,
}) => {
  const { payload } = await decodeGamekit413WithProfile(await readFile('public/originals/EULA-e.dat'))
  const source = readStructuredTable(payload, 'eula', t)
  await selectCatalog(page, 'eula-ru.dat')
  await button(page, 'Редактировать оригинал').click()
  await button(page, 'Сравнить').click()
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Открыть второй файл').click()
  await (await chooser).setFiles('public/originals/EULA-e.dat')
  await expect(page.locator('.compare-list-head .compare-id-column')).toHaveText('Документ')
  const row = page.locator('.compare-row[data-id="1"]')
  await expect(row.locator('.compare-id-column')).toHaveText('EULA')
  await row.locator('.compare-id-column button').click()
  await expect(page.getByRole('dialog', { name: 'Различия · EULA' })).toBeVisible()
  await page.keyboard.press('Escape')
  await row.getByRole('checkbox', { name: 'EULA' }).check()
  await button(page, 'Перенести (1)').click()
  await expect(page.getByRole('dialog')).toContainText('файлы разных языков')
  await button(page, 'Применить').click()
  await expect(row).toHaveCount(0)
  await button(page, 'Редактор').click()
  await checkSingleton(page)
  expect(await downloadRows(page)).toEqual(source)
})
