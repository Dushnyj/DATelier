import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog')
const selectRuSystemMsg = async (page: Page) => {
  await dialog(page).locator('#catalog-search').fill('systemmsg')
  await dialog(page).getByRole('button', { name: 'RU', exact: true }).click()
  await expect(dialog(page).locator('button.catalogGrid')).toHaveCount(1)
  await dialog(page).locator('button.catalogGrid').filter({ hasText: 'systemmsg-ru.dat' }).click()
}

test('creates independently editable sessions from a lazy-loaded original without modifying the source', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/originals/')) requests.push(request.url())
  })
  const sourcePath = 'public/originals/systemmsg-ru.dat'
  const original = await readFile(sourcePath)
  await page.goto('./')
  await expect(page.locator('.startCard')).toBeVisible()
  await expect(page.locator('button.catalogGrid')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Репозиторий GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/Dushnyj/DATelier',
  )
  await btn(page, 'Создать документ').click()
  await expect(dialog(page).getByRole('radio', { name: 'Из оригинала' })).toBeChecked()
  await expect(dialog(page).locator('button.catalogGrid')).toHaveCount(78)
  await selectRuSystemMsg(page)
  expect(requests).toEqual([])
  await dialog(page).getByLabel('Имя файла').fill('library-copy.dat')
  await dialog(page).getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.locator('#file-toggle')).toHaveText('library-copy.dat')
  await expect(page.locator('#row-0')).toBeVisible()
  await page.locator('#row-0').click()
  const chat = page.getByLabel('Сообщение в чате')
  await expect(chat).toHaveValue(/Соединение с сервером/)
  const originalText = await chat.inputValue()
  await chat.fill('Отредактированная копия оригинала')
  await btn(page, 'Новый документ').click()
  await selectRuSystemMsg(page)
  await dialog(page).getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.locator('#file-toggle')).toHaveText('systemmsg-ru.dat')
  await page.locator('#row-0').click()
  await expect(chat).toHaveValue(originalText)
  expect(requests).toHaveLength(2)
  expect(requests.every((url) => new URL(url).pathname.endsWith('/systemmsg-ru.dat'))).toBe(true)
  expect(await readFile(sourcePath)).toEqual(original)

  await page.locator('#file-toggle').click()
  await page.getByRole('option', { name: 'library-copy.dat · Открыт 1', exact: true }).click()
  await expect(chat).toHaveValue('Отредактированная копия оригинала')
  await page.locator('#file-toggle').click()
  await page.getByRole('option', { name: 'Главная', exact: true }).click()
  await expect(page.locator('.startCard')).toBeVisible()
})

test('failed original download stays in Create; empty table succeeds without fetching an original', async ({
  page,
}) => {
  let requests = 0
  await page.route('**/originals/systemmsg-e.dat', async (route) => {
    requests++
    await route.fulfill({ status: 503 })
  })
  await page.goto('./')
  await btn(page, 'Создать документ').click()
  await dialog(page).getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(dialog(page).getByRole('alert')).toContainText('Не удалось загрузить оригинал')
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Создать', exact: true })).toBeEnabled()
  await dialog(page).getByRole('radio', { name: 'Пустая таблица' }).check()
  await dialog(page).getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.locator('#file-toggle')).toHaveText('systemmsg-e.dat')
  await expect(page.getByRole('button', { name: 'Добавьте первое сообщение' })).toBeVisible()
  expect(requests).toBe(1)
})

test('mobile landing and Create have no horizontal overflow and search only opens matching files', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await expect(btn(page, 'Открыть локальный DAT')).toBeVisible()
  await expect(btn(page, 'Создать документ')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await btn(page, 'Создать документ').click()
  const search = dialog(page).locator('#catalog-search')
  await search.fill('does-not-exist')
  await expect(dialog(page).locator('button.catalogGrid')).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: 'Создать', exact: true })).toBeDisabled()
  await search.fill('EULA-e.dat')
  await expect(dialog(page).locator('button.catalogGrid')).toHaveCount(1)
  await expect(dialog(page).getByLabel('Имя файла')).toHaveValue('EULA-e.dat')
  const bounds = await dialog(page).boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
  await dialog(page).getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.locator('.startCard')).toBeVisible()
})
