import { test, expect, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413 } from '../src/gamekit413.ts'
import { readTextTable, writeTextTable, type TextRow } from '../src/textTable.ts'

const t = (_ru: string, en: string) => en
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dictionary = (page: Page) => page.locator('.textDictionary')
const records = (page: Page) => dictionary(page).getByRole('listbox', { name: 'Записи' })
const editor = (page: Page) => page.locator('.textInspector')
const textInput = (page: Page) => editor(page).locator('textarea')
const encoding = (page: Page, name: RegExp) =>
  editor(page).getByRole('group', { name: 'Кодировка ASCF' }).getByRole('button', { name })
const selected = (page: Page) => records(page).getByRole('option', { selected: true })
const query = (page: Page) => dictionary(page).getByRole('textbox', { name: 'Поиск по ID или тексту' })

const profiles = [
  ['sysstring', 'name', 3674],
  ['npcstring', 'string', 6341],
  ['classinfo', 'name', 12],
  ['instantzonedata', 'name', 187],
] as const

for (const [profile, field, count] of profiles) {
  for (const language of ['e', 'ru'] as const) {
    const name = `${profile}-${language}.dat`
    test(`${name} opens in the shared ID/ASCF editor`, async ({ page }) => {
      test.skip(!existsSync(`public/originals/${name}`), 'Original assets are not included in this build.')
      const rows = readTextTable(await decodeGamekit413(await readFile(`public/originals/${name}`)), t)
      expect(rows).toHaveLength(count)
      const first = rows[0]
      await page.goto('./')
      await page.locator('button.catalogGrid').filter({ hasText: name }).click()
      await btn(page, 'Редактировать оригинал').click()
      await expect(editor(page)).toBeVisible()
      await expect(editor(page).locator('.idTag')).toHaveText(`#${first.id}`)
      await expect(editor(page).locator('.textSchema code')).toHaveText(`${field} · ASCF`)
      await expect(textInput(page)).toHaveValue(first.text.replace(/\r\n?/g, '\n'))
      await expect(encoding(page, first.mode === 'a' ? /Latin-1/ : /UTF-16LE/)).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(editor(page).getByRole('checkbox', { name: /Завершающий NUL/ })).toHaveJSProperty(
        'checked',
        first.terminated,
      )
      await expect(selected(page)).toHaveAttribute('id', `row-${first.id}`)
      await expect(selected(page)).toHaveAttribute('aria-setsize', String(count))
      await expect(dictionary(page).locator('.textRecord.head').locator(':scope > *')).toHaveCount(2)
      await expect(page.locator('.preview, .textInspector .tabs')).toHaveCount(0)
    })
  }
}

const sampleRows: TextRow[] = Array.from({ length: 2048 }, (_, i) => ({
  id: 1000 + i,
  text: i === 0 ? 'Original phrase' : `Entry ${1000 + i}`,
  mode: 'a',
  terminated: true,
}))
async function openSample(page: Page) {
  await page.goto('./')
  const pending = page.waitForEvent('filechooser')
  await btn(page, 'Открыть файл').click()
  await (
    await pending
  ).setFiles({
    name: 'sysstring-e-fixture.dat',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(writeTextTable(sampleRows, t)),
  })
  await expect(textInput(page)).toHaveValue(sampleRows[0].text)
}

test('common text editing, encoding, terminator, reset, filters and keyboard navigation', async ({
  page,
}) => {
  await openSample(page)
  const input = textInput(page)
  const latin1 = encoding(page, /Latin-1/)
  const unicode = encoding(page, /UTF-16LE/)
  const terminator = editor(page).getByRole('checkbox', { name: /Завершающий NUL/ })
  const restore = btn(page, 'Восстановить исходную запись')
  const edit = 'Строка для UI\nВторая строка $s1'
  await expect(restore).toBeDisabled()
  await expect(latin1).toHaveAttribute('aria-pressed', 'true')
  await input.fill(edit)
  await expect(unicode).toHaveAttribute('aria-pressed', 'true')
  await expect(latin1).toBeDisabled()
  await expect(dictionary(page).locator('#row-1000')).toHaveClass(/edited/)
  await expect(dictionary(page).locator('#row-1000')).toContainText('Строка для UI')
  await expect(restore).toBeEnabled()
  await terminator.uncheck()
  await expect(terminator).not.toBeChecked()
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(terminator).toBeChecked()
  await expect(input).toHaveValue(edit)
  await btn(page, 'Повторить (Ctrl+Y)').click()
  await expect(terminator).not.toBeChecked()
  await btn(page, 'Только изменённые').click()
  await expect(records(page).getByRole('option')).toHaveCount(1)
  await restore.click()
  await expect(input).toHaveValue('Original phrase')
  await expect(latin1).toHaveAttribute('aria-pressed', 'true')
  await expect(terminator).toBeChecked()
  await expect(restore).toBeDisabled()
  await expect(records(page).getByRole('option')).toHaveCount(0)
  await btn(page, 'Очистить фильтры').click()
  await query(page).fill('entry 2033')
  await expect(records(page).getByRole('option')).toHaveCount(1)
  await query(page).press('Enter')
  await expect(input).toHaveValue('Entry 2033')
  await expect(editor(page).locator('.idTag')).toHaveText('#2033')
  await btn(page, 'Сбросить поиск').click()
  await records(page).focus()
  await records(page).press('End')
  await expect(selected(page)).toHaveAttribute('id', 'row-3047')
  await expect(input).toHaveValue('Entry 3047')
  await expect(records(page).getByRole('option').last()).toHaveAttribute('aria-posinset', '2048')
  expect(await records(page).getByRole('option').count()).toBeLessThan(100)
  await records(page).press('ArrowUp')
  await expect(selected(page)).toHaveAttribute('id', 'row-3046')
  await records(page).press('Home')
  await expect(selected(page)).toHaveAttribute('id', 'row-1000')
  await dictionary(page).getByTitle('Сортировать по ID').click()
  await expect(records(page).getByRole('option').first()).toHaveAttribute('id', 'row-3047')
  await expect(records(page).getByRole('option').first().locator('.mono')).toHaveCSS('text-align', 'center')
  await expect(records(page).getByRole('option').first().locator('.textCell')).toHaveCSS(
    'border-inline-start-width',
    '1px',
  )
})

test('text editor mobile opens the selected record and returns to list', async ({ page }) => {
  await openSample(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dictionary(page)).toBeVisible()
  await expect(editor(page)).toBeHidden()
  await query(page).fill('entry 2040')
  await records(page).getByRole('option').click()
  await expect(editor(page)).toBeVisible()
  await expect(dictionary(page)).toBeHidden()
  await expect(textInput(page)).toHaveValue('Entry 2040')
  await textInput(page).fill('Edit on mobile')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await btn(page, 'К списку').click()
  await expect(dictionary(page)).toBeVisible()
  await expect(editor(page)).toBeHidden()
  await query(page).fill('edit on mobile')
  await expect(records(page).getByRole('option')).toHaveCount(1)
  await expect(records(page).getByRole('option')).toContainText('Edit on mobile')
})

test('add, duplicate and delete share ID validation and record history', async ({ page }) => {
  await openSample(page)
  const dialog = page.getByRole('dialog')
  await btn(page, 'Дублировать').click()
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('ID', { exact: true }).fill('1000')
  await expect(dialog.getByRole('button', { name: 'Добавить', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('alert')).toContainText('Такой ID уже существует')
  await dialog.getByLabel('ID', { exact: true }).fill('9000')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(editor(page).locator('.idTag')).toHaveText('#9000')
  await expect(textInput(page)).toHaveValue('Original phrase')
  await expect(selected(page)).toHaveAttribute('id', 'row-9000')
  await query(page).fill('9000')
  await btn(page, 'Добавить').click()
  await dialog.getByLabel('ID', { exact: true }).fill('9001')
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(editor(page).locator('.idTag')).toHaveText('#9001')
  await expect(textInput(page)).toHaveValue('')
  await expect(query(page)).toHaveValue('')
  await expect(selected(page)).toHaveAttribute('id', 'row-9001')
  await btn(page, 'Удалить').click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(records(page).locator('#row-9001')).toHaveCount(0)
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(editor(page).locator('.idTag')).toHaveText('#9001')
  await expect(textInput(page)).toHaveValue('')
  await expect(selected(page)).toHaveAttribute('id', 'row-9001')
})
