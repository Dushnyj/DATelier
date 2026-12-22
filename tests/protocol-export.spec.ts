import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { DAT_CONTAINERS, type DatContainer } from '../src/datContainer.ts'
import { makeDocument, parseDocument, type ExportSource } from '../src/documents.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { blank } from '../src/model.ts'
import { createStructuredRow } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const container = (page: Page) => dialog(page).getByRole('combobox', { name: 'Контейнер', exact: true })
const format = (page: Page) => dialog(page).getByRole('combobox', { name: 'Формат', exact: true })

async function open(page: Page, name: string, bytes: Uint8Array, label = 'Открыть файл') {
  const chooser = page.waitForEvent('filechooser')
  await button(page, label).click()
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) })
}

async function showExport(page: Page) {
  await button(page, 'Скачать').click()
  await format(page).selectOption('dat')
  await expect(container(page)).toHaveValue('GamekitData413')
  await expect(container(page).locator('option')).toHaveCount(2)
  await expect(container(page).locator('option:checked')).toContainText('GamekitData413')
}

async function download(page: Page, name: string) {
  const pending = page.waitForEvent('download', { timeout: 90000 })
  await dialog(page).getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe(name)
  await expect(dialog(page)).toHaveCount(0)
  return readFile(await file.path())
}

function systemSource(name: string, text: string, tag?: DatContainer): ExportSource {
  const rows = [{ ...blank(42), message: text }]
  return {
    kind: 'systemmsg',
    rows,
    doc: { name, layout: 'Interlude', format: 'dat', container: tag, rows },
  }
}

test('export preserves imported Gamekit CRC and only offers Gamekit or explicit unencrypted DAT', async ({
  page,
}) => {
  const name = 'SystemMsg-ru.dat'
  const source = systemSource(name, 'Обычная строка', 'GamekitData413')
  const original = await makeDocument(source, 'dat', t, undefined, {
    container: 'GamekitData413',
    crcProfile: 'Lineage2Ver413',
    filename: name,
  })
  await page.goto('./')
  await open(page, name, original)
  const message = page.getByRole('textbox', { name: 'Сообщение в чате', exact: true })
  await expect(message).toHaveValue('Обычная строка')
  await showExport(page)
  expect(await download(page, name)).toEqual(Buffer.from(original))
  const updated = 'Проверка Gamekit'
  await message.fill(updated)
  await showExport(page)
  const saved = await download(page, name)
  const decoded = await decodeGamekit413WithProfile(saved)
  expect(decoded.crcProfile).toBe('Lineage2Ver413')
  expect((await parseDocument(name, saved, t)).rows).toEqual([{ ...blank(42), message: updated }])

  await showExport(page)
  await container(page).selectOption('plain')
  const plain = await download(page, name)
  const plainDoc = await parseDocument(name, plain, t)
  expect(plainDoc.container).toBeUndefined()
  expect(plainDoc.rows).toEqual([{ ...blank(42), message: updated }])
  await expect(message).toHaveValue(updated)

  await showExport(page)
  for (const other of ['json', 'txt'] as const) {
    await format(page).selectOption(other)
    await expect(container(page)).toHaveCount(0)
  }
  await format(page).selectOption('json')
  const project = JSON.parse((await download(page, 'SystemMsg-ru.json')).toString())
  expect(project.container).toBe('GamekitData413')
  expect(project.crcProfile).toBe('Lineage2Ver413')

  await open(page, name, plain)
  await expect(message).toHaveValue(updated)
  await showExport(page)
  const reencrypted = await download(page, name)
  expect((await parseDocument(name, reencrypted, t)).container).toBe('GamekitData413')
  expect((await parseDocument(name, reencrypted, t)).rows).toEqual(plainDoc.rows)
})

test('other physical container protocols are rejected by the editor and comparison without losing current rows', async ({
  page,
}) => {
  test.setTimeout(120000)
  const name = 'systemmsg-ru.dat'
  const current = systemSource(name, 'Текущая запись', 'GamekitData413')
  await page.goto('./')
  await open(page, name, await makeDocument(current, 'dat', t))
  const message = page.getByRole('textbox', { name: 'Сообщение в чате', exact: true })
  await expect(message).toHaveValue('Текущая запись')
  for (const tag of DAT_CONTAINERS.filter((tag) => tag !== 'GamekitData413')) {
    const source = systemSource(name, 'Отклонить этот файл', tag)
    await open(page, name, await makeDocument(source, 'dat', t))
    const alert = page.getByRole('alert')
    await expect(alert).toContainText(tag)
    await expect(alert).toContainText('GamekitData413')
    await page.keyboard.press('Escape')
    await expect(message).toHaveValue('Текущая запись')
  }
  await button(page, 'Сравнить').click()
  const unsupported = systemSource(name, 'Отклонить этот источник', 'Lineage2Ver413')
  await open(page, name, await makeDocument(unsupported, 'dat', t), 'Открыть второй файл')
  await expect(page.getByRole('alert')).toContainText('Lineage2Ver413')
  await page.keyboard.press('Escape')
  await button(page, 'Редактор').click()
  await expect(message).toHaveValue('Текущая запись')
})

test('old decoded structured project imports locally but defaults to Gamekit on export', async ({
  page,
}) => {
  const name = 'additionaleffect.dat'
  const row = createStructuredRow('additionaleffect', [100])
  row.values.name = { text: 'SomeEffect.Basic', mode: 'a', terminated: true }
  const rows = [row]
  await page.goto('./')
  await open(
    page,
    'additionaleffect.json',
    Buffer.from(
      JSON.stringify({ datelier: 1, profile: 'additionaleffect', container: 'Lineage2Ver413', rows }),
    ),
  )
  const resource = page.locator('.structuredInspector [data-field="name"]').getByRole('textbox')
  await expect(resource).toHaveValue('SomeEffect.Basic')
  await resource.fill('SomeEffect.Changed')
  await showExport(page)
  const reopened = await parseDocument(name, await download(page, name), t)
  expect(reopened.container).toBe('GamekitData413')
  expect(reopened.rows).toEqual([
    {
      ...row,
      values: { ...row.values, name: { text: 'SomeEffect.Changed', mode: 'a', terminated: true } },
    },
  ])
  await showExport(page)
  await page.setViewportSize({ width: 390, height: 844 })
  const modal = (await dialog(page).boundingBox())!
  expect(modal.x).toBeGreaterThanOrEqual(0)
  expect(modal.x + modal.width).toBeLessThanOrEqual(390)
  await expect(dialog(page).locator('form')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Закрыть', exact: true }).click()
})
