import { expect, test } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const profile = 'optiondata_client'
const filename = `${profile}-ru.dat`
const lastId = '61201'

test('OptionData_Client finds and edits a high-ID row, encrypts the whole table, and reopens it', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { payload, crcProfile } = await decodeGamekit413WithProfile(
    await readFile(`public/originals/${filename}`),
  )
  const originalRows = readStructuredTable(payload, profile, t)
  const table = page.locator('.structuredDictionary')
  const editor = page.locator('.structuredInspector')
  const desc = (key: string) => editor.locator(`[data-field="${key}"] textarea`)
  const selected = table.getByRole('option', { selected: true })

  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: filename }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await page.getByRole('button', { name: 'Редактировать оригинал', exact: true }).click()
  await expect(selected).toHaveAttribute('aria-setsize', '61198', { timeout: 15_000 })
  await expect(selected).toHaveAttribute('data-record-key', '1')

  const fields = {
    effect1_desc: {
      text: 'Шанс магического критического удара +2,5%',
      mode: 'u' as const,
      terminated: true,
    },
    effect2_desc: { text: 'Accuracy +5', mode: 'a' as const, terminated: true },
    effect3_desc: { text: 'Дополнительный эффект', mode: 'u' as const, terminated: true },
  }
  const selectLast = async () => {
    // The full ID:level:variation search must work independently of the
    // currently virtualized rows and find the last physical record directly.
    await table.locator('#list-query').fill(`${lastId}:2000:2`)
    await table.locator(`[data-record-key="${lastId}"]`).click()
    await expect(selected).toHaveAttribute('data-record-key', lastId)
  }
  await selectLast()
  await expect(desc('effect1_desc')).toHaveValue('Шанс Крит. Атк. магией +1,5%')
  await expect(desc('effect2_desc')).toHaveValue('')
  await expect(desc('effect3_desc')).toHaveValue('')
  for (const [key, value] of Object.entries(fields)) {
    await desc(key).fill(value.text)
    await expect(desc(key)).toHaveValue(value.text)
  }

  await page.getByRole('button', { name: 'Скачать', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 95_000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const downloaded = await pending
  const bytes = await readFile(await downloaded.path())
  const result = await decodeGamekit413WithProfile(bytes)
  expect(result.crcProfile).toBe(crcProfile)
  const expected = originalRows.map((row) =>
    row.id === lastId ? { ...row, values: { ...row.values, ...fields } } : row,
  )
  assert.deepEqual(readStructuredTable(result.payload, profile, t), expected)

  // Open the actual browser download as a second document in the editor.
  await page.locator('input[aria-label="SystemMsg"]').setInputFiles({
    name: `${profile}-ru-validated.dat`,
    mimeType: 'application/octet-stream',
    buffer: bytes,
  })
  await expect(selected).toHaveAttribute('aria-setsize', '61198', { timeout: 15_000 })
  await selectLast()
  for (const [key, value] of Object.entries(fields)) await expect(desc(key)).toHaveValue(value.text)
})
