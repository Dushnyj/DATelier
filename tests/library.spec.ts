import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { blank } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'
import { encodeGamekit413 } from '../src/gamekit413.ts'

test('home and schema browsing never request client files; DAT can be opened by dropping a local file', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('./')
  await expect(page.locator('button.catalogGrid')).toHaveCount(0)
  await page.getByRole('button', { name: 'Создать документ', exact: true }).click()
  await expect(page.locator('button.catalogGrid')).toHaveCount(78)
  await page.locator('#catalog-search').fill('systemmsg')
  await expect(page.locator('button.catalogGrid')).toHaveCount(2)
  await page.locator('button.catalogGrid').filter({ hasText: 'systemmsg-ru.dat' }).click()
  await expect(page.getByRole('dialog').getByLabel('Имя файла')).toHaveValue('systemmsg-ru.dat')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const bytes = await encodeGamekit413(
    writePlain([{ ...blank(42), message: 'Локальная запись' }], 'Interlude'),
  )
  const data = await page.evaluateHandle(
    ({ bytes }) => {
      const transfer = new DataTransfer()
      transfer.items.add(
        new File([new Uint8Array(bytes)], 'my-backup.DAT', { type: 'application/octet-stream' }),
      )
      return transfer
    },
    { bytes: Array.from(bytes) },
  )
  await page.locator('body').dispatchEvent('drop', { dataTransfer: data })
  await data.dispose()
  await expect(page.locator('#file-toggle')).toHaveText('my-backup.DAT')
  await page.locator('#row-42').click()
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Локальная запись')
  expect(requests.filter((url) => /(?:\/originals\/|\.dat(?:[?#]|$))/i.test(url))).toEqual([])
  expect(
    requests.every((url) => !url.startsWith('http') || url.startsWith('http://127.0.0.1:4179/DATelier/')),
  ).toBe(true)
})

// The identical local original is recognized by its fingerprint, without
// fetching any client data from the site. Even a name with no extension is
// preserved for binary export.
test('direct PC import detects an exact renamed text original and preserves the extensionless filename', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('./')
  const name = 'Моя копия без расширения'
  const bytes = await readFile('public/originals/classinfo-ru.dat')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Открыть локальный DAT', exact: true }).click()
  await (await chooser).setFiles({ name, buffer: bytes, mimeType: 'application/octet-stream' })
  await expect(page.locator('#file-toggle')).toHaveText(name)
  await expect(page.locator('.textSchema')).toContainText('Информация о классах')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Скачать', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe(name)
  expect(await readFile(await file.path())).toEqual(bytes)
  expect(requests.filter((url) => /(?:\/originals\/|\.dat(?:[?#]|$))/i.test(url))).toEqual([])
})
