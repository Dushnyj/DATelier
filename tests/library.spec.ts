import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { blank } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'
import { encodeGamekit413 } from '../src/gamekit413.ts'

test('start actions fit both languages, stay local and restore language focus after Escape', async ({
  page,
}) => {
  const files: string[] = []
  page.on('request', (request) => {
    if (/\/originals\/|\.dat(?:[?#]|$)/i.test(request.url())) files.push(request.url())
  })
  await page.goto('./')
  const toggle = page.locator('.lang button[aria-expanded]')
  await toggle.press('Enter')
  const en = page.getByRole('button', { name: 'English' })
  await en.focus()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  for (const locale of ['ru', 'en']) {
    if (locale === 'en') {
      await toggle.press('Enter')
      await en.press('Enter')
      await expect(toggle).toBeFocused()
    }
    await expect(page.locator('html')).toHaveAttribute('lang', locale)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      locale === 'ru' ? 'Откройте DAT-файл' : 'Open a DAT file',
    )
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [700, 860],
      [701, 768],
      [1280, 720],
    ] as const) {
      await page.setViewportSize({ width, height })
      const buttons = page.locator('.startCard button')
      await expect(buttons).toHaveCount(2)
      for (const button of await buttons.all()) await expect(button).toBeInViewport({ ratio: 1 })
      for (const region of ['.top', '.homeView', '.startDesk']) {
        expect(await page.locator(region).evaluate((el) => el.scrollWidth - el.clientWidth), region).toBe(0)
      }
    }
  }
  await toggle.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('button', { name: 'Open local DAT' })).toBeFocused()
  expect(files).toEqual([])
})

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
