import { expect, test } from '@playwright/test'
import { blank } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'
import { encodeGamekit413 } from '../src/gamekit413.ts'

test('home and schema browsing never request client files; DAT can be opened by dropping a local file', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto('./')
  await expect(page.locator('button.catalogGrid')).toHaveCount(78)
  await page.locator('#catalog-search').fill('systemmsg')
  await expect(page.locator('button.catalogGrid')).toHaveCount(2)
  await page.locator('button.catalogGrid').filter({ hasText: 'systemmsg-ru.dat' }).click()
  await expect(page.locator('.selectedType h3')).toHaveText('systemmsg-ru.dat')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const bytes = await encodeGamekit413(
    writePlain([{ ...blank(42), message: 'Локальная запись' }], 'Interlude'),
  )
  const data = await page.evaluateHandle(
    ({ bytes }) => {
      const transfer = new DataTransfer()
      transfer.items.add(
        new File([new Uint8Array(bytes)], 'systemmsg-ru.dat', { type: 'application/octet-stream' }),
      )
      return transfer
    },
    { bytes: Array.from(bytes) },
  )
  await page.locator('body').dispatchEvent('drop', { dataTransfer: data })
  await data.dispose()
  await expect(page.locator('#file-toggle')).toHaveText('systemmsg-ru.dat')
  await page.locator('#row-42').click()
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Локальная запись')
  expect(requests.filter((url) => /(?:\/originals\/|\.dat(?:[?#]|$))/i.test(url))).toEqual([])
  expect(
    requests.every((url) => !url.startsWith('http') || url.startsWith('http://127.0.0.1:4179/DATelier/')),
  ).toBe(true)
})
