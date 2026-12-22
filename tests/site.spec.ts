import { test, expect, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { blank, rgb, type Row } from '../src/model.ts'
import { writePlain } from '../src/plain.ts'
import { encodeGamekit413 } from '../src/gamekit413.ts'

const browserIssues = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  browserIssues.set(page, issues)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('response', (resp) => {
    if (resp.status() >= 400) issues.push(resp.url())
  })
  page.on('request', (req) => {
    if (
      req.url().startsWith('http') &&
      (!req.url().startsWith('http://127.0.0.1:4179/DATelier/') || req.method() !== 'GET')
    )
      issues.push(req.url())
  })
  await page.goto('./')
  await expect(page.getByText('DATelier', { exact: true })).toBeVisible()
})
test.afterEach(async ({ page }) => expect(browserIssues.get(page)).toEqual([]))

async function exported(page: Page, fmt: 'dat' | 'json' | 'txt') {
  await btn(page, 'Скачать').click()
  await page.getByRole('combobox', { name: 'Формат', exact: true }).selectOption(fmt)
  const downloading = page.waitForEvent('download')
  await page.locator('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
  const file = await downloading
  return {
    name: file.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: await readFile(await file.path()),
  }
}
const input = (p: Page) => p.locator('input[aria-label="SystemMsg"]')
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const positions = (p: Page) => p.getByRole('group', { name: 'Положение на экране', exact: true })
const positionButton = (p: Page, name: string) => positions(p).getByRole('button', { name, exact: true })
async function chooseFile(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const pending = page.waitForEvent('filechooser')
  await btn(page, 'Открыть файл').click()
  await (await pending).setFiles(file)
}

function table(name = 'messages.txt', count = 8) {
  const header =
    'id\tUNK_0\tmessage\tgroup\trgba[0]\trgba[1]\trgba[2]\trgba[3]\titem_sound\tsys_msg_ref\tUNK_1[0]\tUNK_1[1]\tUNK_1[2]\tUNK_1[3]\tUNK_1[4]\tsub_msg\ttype'
  const lines = Array.from({ length: count }, (_, i) => {
    const title = i === 4 ? 'Ваш уровень повышен!' : 'Сообщение ' + (1000 + i)
    return [
      1000 + i,
      1,
      'u,' + title + '\\0',
      2,
      '79',
      i === 4 ? 'D4' : '9B',
      i === 4 ? 'FF' : 'B0',
      i === 3 ? '80' : 'FF',
      i === 3 ? 'a,Bell\\0' : 'a,',
      'a,',
      5,
      0,
      3,
      1,
      1,
      'u,' + title + '\\0',
      'a,system\\0',
    ].join('\t')
  })
  return { name, mimeType: 'text/plain', buffer: Buffer.from([header, ...lines].join('\n')) }
}
async function editTable(page: Page) {
  await chooseFile(page, table())
  await page.locator('#row-1004').click()
}

const comparisonRow = (page: Page, id: number) => page.locator(`.compare-row[data-id="${id}"]`)

function comparisonProject(name: string, rows: Row[]) {
  return {
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ datelier: 1, layout: 'Interlude', rows })),
  }
}

async function comparisonDat(name: string, rows: Row[]) {
  return {
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await encodeGamekit413(writePlain(rows, 'Interlude'))),
  }
}

async function openComparisonDonor(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await btn(page, 'Сравнить').click()
  const chooser = page.waitForEvent('filechooser')
  await btn(page, 'Открыть второй файл').click()
  await (await chooser).setFiles(file)
}

test('ID and message use the record color without a separate swatch', async ({ page }) => {
  await editTable(page)
  const row = page.locator('#row-1004')
  const expectColor = async (rgb: string) => {
    await expect(row.locator('.mono')).toHaveCSS('color', rgb)
    await expect(row.locator('.msg')).toHaveCSS('color', rgb)
    await expect(row.locator('.kind')).not.toHaveCSS('color', rgb)
  }
  await expect(page.locator('.records .swatch')).toHaveCount(0)
  await expectColor('rgb(255, 212, 121)')
  await page.getByLabel('Цвет', { exact: true }).fill('#799BB0')
  await expectColor('rgb(121, 155, 176)')
  await page.locator('#row-1005').click()
  await row.hover()
  await expectColor('rgb(121, 155, 176)')
  await page.setViewportSize({ width: 390, height: 844 })
  await btn(page, 'К списку').click()
  await expectColor('rgb(121, 155, 176)')
  await expect(row.locator('.mono')).toBeVisible()
})

test('message table has aligned column dividers and centered service columns', async ({ page }) => {
  await chooseFile(page, table('columns.txt', 100))
  for (const width of [1920, 920, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const row = page.locator('#row-1000')
    await expect(row).toBeVisible()
    await expect(row.locator('.mono')).toHaveCSS('text-align', 'center')
    const layout = await row.evaluate((element) => {
      const visibleCells = (parent: Element) =>
        Array.from(parent.children).filter((child) => getComputedStyle(child).display !== 'none')
      const cells = visibleCells(element)
      const header = visibleCells(document.querySelector('.record.head')!)
      const rect = (cell: Element) => cell.getBoundingClientRect()
      const idText = document.createRange()
      idText.selectNodeContents(cells[0])
      const text = idText.getBoundingClientRect()
      return {
        centerOffset: Math.abs(text.x + text.width / 2 - (rect(cells[0]).x + rect(cells[0]).width / 2)),
        aligned: cells.every(
          (cell, index) =>
            Math.abs(rect(cell).left - rect(header[index]).left) <= 1 &&
            Math.abs(rect(cell).right - rect(header[index]).right) <= 1,
        ),
        dividers: [...cells.slice(1), ...header.slice(1)].every(
          (cell) => getComputedStyle(cell).borderInlineStartWidth === '1px',
        ),
        textAlignment: [cells, header].every((columns) =>
          columns.every(
            (cell, index) => getComputedStyle(cell).textAlign === (index === 1 ? 'left' : 'center'),
          ),
        ),
      }
    })
    expect(layout.centerOffset, `ID at width ${width}`).toBeLessThanOrEqual(1)
    expect(layout.aligned, `column alignment at width ${width}`).toBe(true)
    expect(layout.dividers, `column dividers at width ${width}`).toBe(true)
    expect(layout.textAlignment, `cell text alignment at width ${width}`).toBe(true)
  }
})

test('BGRA colors in list and preview, independent reset and combined color filtering', async ({
  page,
}) => {
  await chooseFile(page, table())
  const hex = page.getByLabel('Цвет', { exact: true })
  const reset = btn(page, 'Сбросить цвет')
  const opacity = page.getByRole('slider')
  await expect(hex).toHaveValue('#B09B79')
  await expect(reset).toBeDisabled()
  for (const selector of ['#row-1000 .mono', '#row-1000 .msg', '.bubble', '.floating']) {
    await expect(page.locator(selector)).toHaveCSS('color', 'rgb(176, 155, 121)')
  }
  await btn(page, 'Фильтры').click()
  const colored = page.getByRole('checkbox', { name: 'Только цветные' })
  await colored.check()
  await expect(page.locator('.row')).toHaveCount(2)
  await expect(page.locator('#row-1004')).toBeVisible()
  await page.getByLabel('Показать').selectOption('sound')
  await expect(page.locator('.row')).toHaveCount(1)
  await page.locator('#row-1003').click()
  await expect(opacity).toHaveValue('128')
  await expect(hex).toHaveValue('#B09B79')
  await hex.fill('#123456')
  await expect(page.locator('.floating')).toHaveCSS('color', 'rgb(18, 52, 86)')
  await reset.click()
  await expect(hex).toHaveValue('#B09B79')
  await expect(opacity).toHaveValue('128')
  await expect(page.locator('#row-1003')).toBeVisible()
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(hex).toHaveValue('#123456')
  await btn(page, 'Повторить (Ctrl+Y)').click()
  await expect(hex).toHaveValue('#B09B79')
  await opacity.press('End')
  await expect(page.locator('.row')).toHaveCount(0)
  await btn(page, 'Сбросить фильтры').click()
  await expect(page.locator('.row')).toHaveCount(8)
  await page.setViewportSize({ width: 375, height: 812 })
  await btn(page, 'К списку').click()
  await btn(page, 'Фильтры').click()
  await expect(colored).not.toBeChecked()
  await colored.check()
  await expect(page.locator('.row')).toHaveCount(1)
  await page.locator('#row-1004').click()
  await reset.click()
  await expect(hex).toHaveValue('#B09B79')
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Ваш уровень повышен!')
})

test('live editing, undo, redo, previews and lossless DAT / TXT / JSON reopen', async ({ page }) => {
  await editTable(page)
  const chat = page.getByLabel('Сообщение в чате')
  const screen = page.getByLabel('Сообщение на экране')
  await chat.fill('Вы нашли $s1 рун')
  await screen.fill('Готово!')
  await expect(page.locator('.floating')).toContainText('Готово!')
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(screen).toHaveValue('Ваш уровень повышен!')
  await btn(page, 'Повторить (Ctrl+Y)').click()
  await page.getByLabel('Цвет', { exact: true }).fill('#34BC79')
  await page.getByLabel('Длительность').selectOption('10')
  await page.getByRole('switch').click()
  await expect(page.locator('.star')).toHaveCount(0)
  await btn(page, 'Развернуть предпросмотр').click()
  await expect(page.locator('dialog .bubble')).toContainText('Вы нашли $s1 рун')
  await page.locator('dialog').getByRole('button', { name: 'Воспроизвести' }).click()
  await page.keyboard.press('Escape')
  for (const fmt of ['dat', 'txt', 'json'] as const) {
    const payload = await exported(page, fmt)
    expect(payload.name.endsWith('.' + fmt)).toBe(true)
    await chooseFile(page, payload)
    await expect(page.locator('dialog')).toHaveCount(0)
    await page.locator('button.record').filter({ hasText: '1004' }).click()
    await expect(chat).toHaveValue('Вы нашли $s1 рун')
    await expect(screen).toHaveValue('Готово!')
    await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#34BC79')
    await expect(page.getByLabel('Длительность')).toHaveValue('10')
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  }
})

test('screen position grid, speed presets and native color picker preserve stored codes', async ({
  page,
}) => {
  await editTable(page)
  await expect(page.getByLabel('Цвет', { exact: true })).toBeVisible()
  const palette = page.getByLabel('Палитра', { exact: true })
  await expect(palette).toBeVisible()
  await expect(palette).toHaveAttribute('type', 'color')
  await expect(page.getByRole('button', { name: /^#[0-9A-F]{6}$/i })).toHaveCount(0)
  await palette.fill('#123456')
  await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#123456')

  const buttons = positions(page).getByRole('button')
  await expect(buttons).toHaveCount(9)
  const grid = [
    ['Верх слева', '1'],
    ['Верх по центру', '2'],
    ['Верх справа', '3'],
    ['Середина слева', '4'],
    ['Центр', '5'],
    ['Середина справа', '6'],
    ['Выключено', 'X'],
    ['Низ по центру', '7'],
    ['Низ справа', '8'],
  ] as const
  for (const [index, [name, glyph]] of grid.entries()) {
    await expect(buttons.nth(index)).toHaveAccessibleName(name)
    await expect(buttons.nth(index)).toHaveText(glyph)
  }
  const bounds = await Promise.all(grid.map(([name]) => positionButton(page, name).boundingBox()))
  for (const [index, box] of bounds.entries()) {
    expect(box, grid[index][0]).not.toBeNull()
    if (index % 3 > 0) {
      expect(box!.x).toBeGreaterThan(bounds[index - 1]!.x)
      expect(Math.abs(box!.y - bounds[index - 1]!.y)).toBeLessThan(2)
    }
    if (index >= 3) {
      expect(box!.y).toBeGreaterThan(bounds[index - 3]!.y)
      expect(Math.abs(box!.x - bounds[index - 3]!.x)).toBeLessThan(2)
    }
  }
  await expect(positionButton(page, 'Центр')).toHaveAttribute('aria-pressed', 'true')
  const speed = page.getByRole('combobox', { name: 'Скорость', exact: true })
  for (const [code, label] of [
    ['0', 'Мгновенно'],
    ['1', 'Медленно'],
    ['11', 'Плавно'],
  ]) {
    await expect(speed.locator(`option[value="${code}"]`)).toHaveText(label)
  }
  for (const [position, speedCode] of [
    ['Верх по центру', '11'],
    ['Выключено', '0'],
  ] as const) {
    await positionButton(page, position).click()
    await speed.selectOption(speedCode)
    await expect(positionButton(page, position)).toHaveAttribute('aria-pressed', 'true')
    await expect(positions(page).locator('button[aria-pressed="true"]')).toHaveCount(1)
    const saved = await exported(page, 'dat')
    await chooseFile(page, saved)
    await page.locator('#row-1004').click()
    await expect(positionButton(page, position)).toHaveAttribute('aria-pressed', 'true')
    await expect(speed).toHaveValue(speedCode)
    await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#123456')
  }
  await expect(page.locator('.floating')).toHaveCount(0)
})

test('parameter dropdowns preserve unknown codes, Unicode modes and the DATelier v1 layout', async ({
  page,
}) => {
  const file = table('parameters.txt')
  const lines = file.buffer.toString().split('\n')
  const index = lines.findIndex((line) => line.startsWith('1004\t'))
  const cells = lines[index].split('\t')
  cells[3] = '987'
  cells[9] = 'u,служебная ссылка\\0'
  cells[13] = '73'
  cells[16] = 'u,особый тип\\0'
  lines[index] = cells.join('\t')
  file.buffer = Buffer.from(lines.join('\n'))
  await chooseFile(page, file)
  await page.locator('#row-1004').click()
  await btn(page, 'Параметры').click()
  await expect(page.locator('.preview')).toHaveCount(0)
  const select = (name: string) => page.getByRole('combobox', { name, exact: true })
  const group = select('Group'),
    type = select('Тип'),
    speed = select('Код скорости'),
    messageMode = select('Кодировка текста в чате'),
    typeMode = select('Кодировка типа сообщения'),
    refMode = select('Кодировка Sys Msg Ref')
  const unknown = async () => {
    await expect(group).toHaveValue('987')
    await expect(type).toHaveValue('особый тип')
    await expect(speed).toHaveValue('73')
    await expect(page.getByLabel('Sys Msg Ref', { exact: true })).toHaveValue('служебная ссылка')
    for (const mode of [messageMode, typeMode, refMode]) {
      await expect(mode).toHaveValue('u')
      await expect(mode.locator('option[value="a"]')).toBeDisabled()
    }
  }
  await expect(
    page.getByRole('heading', { name: 'Кодировка строк · High Five (Scryde)', exact: true }),
  ).toBeVisible()
  await unknown()
  await page.locator('#row-1005').click()
  await group.selectOption('4')
  await type.selectOption('damage')
  await speed.selectOption('11')
  await typeMode.selectOption('u')
  const json = JSON.parse((await exported(page, 'json')).buffer.toString())
  expect(json.datelier).toBe(1)
  expect(json.layout).toBe('Interlude')
  expect(json.rows.find((r: { id: number }) => r.id === 1004)).toMatchObject({
    group: 987,
    speed: 73,
    messageMode: 'u',
    type: 'особый тип',
    typeMode: 'u',
    sysMsgRef: 'служебная ссылка',
    sysMsgRefMode: 'u',
  })
  expect(json.rows.find((r: { id: number }) => r.id === 1005)).toMatchObject({
    group: 4,
    speed: 11,
    type: 'damage',
    typeMode: 'u',
  })
  await chooseFile(page, await exported(page, 'dat'))
  await page.locator('#row-1004').click()
  await btn(page, 'Параметры').click()
  await unknown()
  await page.locator('#row-1005').click()
  await expect(group).toHaveValue('4')
  await expect(type).toHaveValue('damage')
  await expect(speed).toHaveValue('11')
  await expect(typeMode).toHaveValue('u')
})

test('compares by ID and transfers only selected fields with reversible history', async ({ page }) => {
  await editTable(page)
  const json = await exported(page, 'json'),
    data = JSON.parse(json.buffer.toString())
  const changed = data.rows.find((r: { id: number }) => r.id === 1004)
  changed.message = 'Из документа-источника'
  changed.colorR = 0
  json.buffer = Buffer.from(JSON.stringify(data))
  await btn(page, 'Сравнить').click()
  const picker = page.waitForEvent('filechooser')
  await btn(page, 'Открыть второй файл').click()
  await (await picker).setFiles(json)
  await btn(page, 'Цвет').click()
  await page.getByLabel('ID 1004').check()
  await btn(page, 'Перенести (1)').click()
  await btn(page, 'Применить').click()
  await expect(page.getByText('Выбранные поля совпадают')).toBeVisible()
  await btn(page, 'Редактор').click()
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Из документа-источника')
  await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#FFD479')
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Ваш уровень повышен!')
})

test('comparison shows exact screen and color differences, preserves missing records and transfers only selected groups', async ({
  page,
}) => {
  const base: Row = {
    ...blank(1004),
    ...rgb('#FFD479'),
    message: 'Исходный чат',
    subMessage: 'Слева на экране',
    subMessageMode: 'u',
    position: 5,
    duration: 3,
    speed: 1,
    head: 1,
  }
  const other: Row = {
    ...base,
    ...rgb('#123456'),
    message: 'Новый чат',
    subMessage: 'Справа на экране',
    position: 3,
    duration: 7,
    speed: 11,
    head: 0,
    opacity: 128,
    itemSound: 'Bell',
    group: 4,
  }
  const baseOnly = { ...blank(1005), message: 'Только рабочая запись' }
  const otherOnly = {
    ...blank(1006),
    message: 'Только новая запись',
    subMessage: 'Весь источник',
    subMessageMode: 'u' as const,
  }
  const unchanged = { ...blank(1007), message: 'Одинаковая запись' }
  const originalRows = [base, baseOnly, unchanged]
  const filename = 'systemmsg-ru.dat'
  await chooseFile(page, await comparisonDat(filename, originalRows))
  await openComparisonDonor(page, await comparisonDat(filename, [other, otherOnly, unchanged]))

  const row = comparisonRow(page, 1004)
  const left = row.locator('[data-side="base"]')
  const right = row.locator('[data-side="other"]')
  await expect(left).toContainText('Исходный чат')
  await expect(right).toContainText('Новый чат')
  await expect(left).toContainText(/Медленно/)
  await expect(right).toContainText(/Плавно/)
  await expect(comparisonRow(page, 1005)).toContainText('Только в рабочем')
  await expect(comparisonRow(page, 1005).locator('[data-side="other"]')).toContainText('Нет записи')
  await expect(comparisonRow(page, 1006)).toContainText('Только в источнике')
  await expect(comparisonRow(page, 1006).locator('[data-side="base"]')).toContainText('Нет записи')
  await expect(comparisonRow(page, 1007)).toHaveCount(0)
  await expect(page.getByLabel('ID 1005', { exact: true })).toBeDisabled()

  await row.getByRole('button', { name: 'Экран · #1004', exact: true }).click()
  const details = page.getByRole('dialog', { name: 'Различия · #1004' })
  const field = (name: string, side: 'base' | 'other') =>
    details.locator(`[data-field="${name}"] [data-side="${side}"]`)
  await expect(details).toContainText('Рабочий файл')
  await expect(details).toContainText('Источник')
  await expect(details.getByRole('button', { name: 'Экран', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(field('subMessage', 'base')).toContainText('Слева на экране')
  await expect(field('subMessage', 'other')).toContainText('Справа на экране')
  await expect(field('position', 'base')).toContainText('Центр')
  await expect(field('position', 'other')).toContainText('Верх справа')
  await expect(field('speed', 'base')).toContainText('Медленно')
  await expect(field('speed', 'other')).toContainText('Плавно')
  await expect(field('duration', 'base')).toContainText('3')
  await expect(field('duration', 'other')).toContainText('7')
  await expect(details.getByText('speed', { exact: true })).toHaveCount(0)
  await expect(details.locator('[data-preview-side="base"]')).toBeVisible()
  await expect(details.locator('[data-preview-side="other"]')).toBeVisible()
  await details.getByRole('button', { name: 'Повторить показ', exact: true }).click()
  await expect(details.locator('[data-preview-side="base"] .diffMiniMessage')).toHaveCSS(
    'animation-duration',
    '0.42s',
  )
  await expect(details.locator('[data-preview-side="other"] .diffMiniMessage')).toHaveCSS(
    'animation-duration',
    '1.1s',
  )
  await page.keyboard.press('Escape')

  await row.getByRole('button', { name: 'Цвет · #1004', exact: true }).click()
  await expect(details.getByRole('button', { name: 'Цвет', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(field('color', 'base')).toContainText('#FFD479')
  await expect(field('color', 'other')).toContainText('#123456')
  await expect(field('opacity', 'base')).toContainText('100%')
  await expect(field('opacity', 'other')).toContainText('50%')
  await expect(details.getByText(/^(colorR|colorG|colorB)$/)).toHaveCount(0)
  await page.keyboard.press('Escape')

  for (const group of ['Чат', 'Цвет', 'Звук', 'Параметры']) await btn(page, group).click()
  await expect(row.getByRole('button', { name: 'Экран · #1004', exact: true })).toBeVisible()
  await expect(row.getByRole('button', { name: 'Цвет · #1004', exact: true })).toHaveCount(0)
  await page.getByLabel('ID 1004', { exact: true }).check()
  await page.getByLabel('ID 1006', { exact: true }).check()
  await btn(page, 'Перенести (2)').click()
  await btn(page, 'Применить').click()
  await expect(comparisonRow(page, 1004)).toHaveCount(0)
  await expect(comparisonRow(page, 1006)).toHaveCount(0)
  await expect(comparisonRow(page, 1005)).toBeVisible()
  await btn(page, 'Редактор').click()
  const updatedRows = JSON.parse((await exported(page, 'json')).buffer.toString()).rows as Row[]
  expect(updatedRows.find((r) => r.id === 1004)).toEqual({
    ...base,
    subMessage: other.subMessage,
    position: other.position,
    duration: other.duration,
    speed: other.speed,
    head: other.head,
  })
  expect(updatedRows.find((r) => r.id === 1005)).toEqual(baseOnly)
  expect(updatedRows.find((r) => r.id === 1006)).toEqual(otherOnly)
  expect(updatedRows.find((r) => r.id === 1007)).toEqual(unchanged)
  await btn(page, 'Отменить (Ctrl+Z)').click()
  expect(JSON.parse((await exported(page, 'json')).buffer.toString()).rows).toEqual(originalRows)
})

test('comparison has one dense virtual scroll and selects all matches including unmounted records', async ({
  page,
}) => {
  const count = 4200
  const rows = Array.from({ length: count }, (_, i) => ({
    ...blank(1000 + i),
    message: `Строка ${1000 + i}`,
  }))
  const source = rows.map((row) => ({ ...row, message: `Исправлено ${row.id}` }))
  await chooseFile(page, comparisonProject('working.json', rows))
  const editorRow = page.locator('#row-1000')
  await expect(editorRow).toBeVisible()
  const editorHeight = (await editorRow.boundingBox())!.height
  expect(editorHeight).toBeLessThanOrEqual(26)
  expect(editorHeight).toBeGreaterThanOrEqual(20)
  await openComparisonDonor(page, comparisonProject('source.json', source))
  const scroll = page.locator('.compare-list-scroll')
  const first = comparisonRow(page, 1000)
  const lastId = rows.at(-1)!.id
  const last = comparisonRow(page, lastId)
  await expect(first).toBeVisible()
  const compareHeight = (await first.boundingBox())!.height
  expect(compareHeight).toBeLessThanOrEqual(26)
  expect(compareHeight).toBeGreaterThanOrEqual(20)
  expect(await page.locator('.compare-row').count()).toBeLessThan(120)
  await expect(last).toHaveCount(0)
  await expect(btn(page, 'Следующая страница')).toHaveCount(0)
  await expect(page.getByLabel('Страница', { exact: true })).toHaveCount(0)

  const selectAll = page.getByLabel('Выбрать все найденные', { exact: true })
  await selectAll.check()
  await expect(btn(page, `Перенести (${count})`)).toBeEnabled()
  await scroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(last).toBeVisible()
  await expect(page.getByLabel(`ID ${lastId}`, { exact: true })).toBeChecked()
  await expect(first).toHaveCount(0)
  expect(await page.locator('.compare-row').count()).toBeLessThan(120)
  await page.getByLabel(`ID ${lastId}`, { exact: true }).uncheck()
  await expect(btn(page, `Перенести (${count - 1})`)).toBeEnabled()
  await expect(selectAll).toHaveJSProperty('indeterminate', true)
  await scroll.evaluate((element) => {
    element.scrollTop = 0
  })
  await expect(first).toBeVisible()
  await expect(page.getByLabel('ID 1000', { exact: true })).toBeChecked()
})

test('catalog SystemMsg EN and RU can be compared directly without opening a second editing session', async ({
  page,
}) => {
  test.skip(
    !existsSync('public/originals/systemmsg-e.dat') || !existsSync('public/originals/systemmsg-ru.dat'),
    'Only the index is included in this build.',
  )
  await btn(page, 'Редактировать оригинал').click()
  await expect(page.locator('#row-0')).toBeVisible()
  await btn(page, 'Сравнить').click()
  const source = page.getByRole('combobox', { name: 'Источник сравнения', exact: true })
  await source.selectOption('catalog:systemmsg-e.dat')
  await expect(page.getByText('Выбранные поля совпадают', { exact: true })).toBeVisible()
  await source.selectOption('catalog:systemmsg-ru.dat')
  const row = comparisonRow(page, 0)
  await expect(row.locator('[data-side="base"]')).toContainText('You have been disconnected')
  await expect(row.locator('[data-side="other"]')).toContainText('Соединение с сервером')
  await row.getByRole('button', { name: 'Чат · #0', exact: true }).click()
  const details = page.getByRole('dialog', { name: 'Различия · #0' })
  await expect(details).toContainText('systemmsg-e.dat')
  await expect(details).toContainText('systemmsg-ru.dat')
  await expect(details.locator('[data-field="message"] [data-side="base"]')).toContainText(
    'You have been disconnected',
  )
  await expect(details.locator('[data-field="message"] [data-side="other"]')).toContainText(
    'Соединение с сервером',
  )
  await page.keyboard.press('Escape')
  await btn(page, 'Редактор').click()
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue(/You have been disconnected/)
  await expect(page.locator('#file-toggle')).toHaveText('systemmsg-e.dat')
})

test('comparison takes a snapshot of current edits in an opened document without changing its session', async ({
  page,
}) => {
  const workingName = 'working.json'
  const sourceName = 'source.json'
  await chooseFile(page, comparisonProject(workingName, [{ ...blank(1004), message: 'Рабочая запись' }]))
  await chooseFile(page, comparisonProject(sourceName, [{ ...blank(1004), message: 'Начальный источник' }]))
  const chat = page.getByLabel('Сообщение в чате')
  await expect(chat).toHaveValue('Начальный источник')
  await chat.fill('Правка до сравнения')

  async function switchSession(name: string) {
    await page.locator('#file-toggle').click()
    await expect(page.locator('.fileOption.local')).toHaveCount(2)
    await page.locator('.fileOption.local').filter({ hasText: name }).getByRole('option').click()
    await expect(page.locator('#file-toggle')).toHaveText(name)
  }

  await switchSession(workingName)
  await btn(page, 'Сравнить').click()
  await page
    .getByRole('combobox', { name: 'Источник сравнения' })
    .selectOption({ label: `Открыт · ${sourceName} (#2)` })
  const row = comparisonRow(page, 1004)
  await expect(row.locator('[data-side="base"]')).toContainText('Рабочая запись')
  await expect(row.locator('[data-side="other"]')).toContainText('Правка до сравнения')

  await switchSession(sourceName)
  await expect(chat).toHaveValue('Правка до сравнения')
  await chat.fill('Правка после создания снимка')
  await switchSession(workingName)
  await btn(page, 'Сравнить').click()
  await expect(row.locator('[data-side="other"]')).toContainText('Правка до сравнения')
  await expect(row.locator('[data-side="other"]')).not.toContainText('Правка после создания снимка')
  await page.getByLabel('ID 1004', { exact: true }).check()
  await btn(page, 'Перенести (1)').click()
  await btn(page, 'Применить').click()
  await btn(page, 'Редактор').click()
  await expect(chat).toHaveValue('Правка до сравнения')
  await switchSession(sourceName)
  await expect(chat).toHaveValue('Правка после создания снимка')

  await switchSession(workingName)
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(chat).toHaveValue('Рабочая запись')
  await switchSession(sourceName)
  await expect(chat).toHaveValue('Правка после создания снимка')
})
test('catalog only exposes supported originals without read-only or hash panels', async ({ page }) => {
  const toggle = page.locator('#file-toggle')
  await expect(toggle).toHaveText('systemmsg-e.dat')
  await expect(page.locator('button.catalogGrid > span:first-child')).toHaveText([
    'systemmsg-e.dat',
    'systemmsg-ru.dat',
    'sysstring-e.dat',
    'sysstring-ru.dat',
    'npcstring-e.dat',
    'npcstring-ru.dat',
    'classinfo-e.dat',
    'classinfo-ru.dat',
    'instantzonedata-e.dat',
    'instantzonedata-ru.dat',
    'obscene-e.dat',
    'obscene-ru.dat',
    'npcname-e.dat',
    'npcname-ru.dat',
    'skillname-e.dat',
    'skillname-ru.dat',
    'itemname-e.dat',
    'itemname-ru.dat',
    'gametip-e.dat',
    'gametip-ru.dat',
    'castlename-e.dat',
    'castlename-ru.dat',
    'servername-e.dat',
    'servername-ru.dat',
    'staticobject-e.dat',
    'staticobject-ru.dat',
    'productname-e.dat',
    'productname-ru.dat',
    'hennagrp-e.dat',
    'hennagrp-ru.dat',
    'symbolname-e.dat',
    'symbolname-ru.dat',
    'huntingzone-e.dat',
    'huntingzone-ru.dat',
    'raiddata-e.dat',
    'raiddata-ru.dat',
    'actionname-e.dat',
    'actionname-ru.dat',
    'commandname-e.dat',
    'commandname-ru.dat',
    'optiondata_client-e.dat',
    'optiondata_client-ru.dat',
    'variationeffectgrp-e.dat',
    'variationeffectgrp-ru.dat',
    'creditgrp-e.dat',
    'creditgrp-ru.dat',
    'EULA-e.dat',
    'eula-ru.dat',
    'AdditionalItemgrp.dat',
    'etcitemgrp.dat',
    'chargrp.dat',
    'Recipe-c.dat',
    'vehiclepartsgrp.dat',
    'skillgrp.dat',
    'skillsoundgrp.dat',
    'skillsoundsource.dat',
    'mobskillanimgrp.dat',
    'musicinfo.dat',
    'shortcutalias.dat',
    'EnterEventgrp.dat',
    'exceptionminimapdata.dat',
    'goodsicon.dat',
    'logongrp.dat',
    'mantleexception.dat',
    'posteffectdata.dat',
    'charcreategrp.dat',
    'sceneplayerdata.dat',
    'ridedata.dat',
    'transformdata.dat',
    'Hairaccessorylocgrp.dat',
    'additionaleffect.dat',
    'ZoneName-e.dat',
    'zonename-ru.dat',
    'questname-e.dat',
    'questname-ru.dat',
    'armorgrp.dat',
    'weapongrp.dat',
    'Npcgrp.dat',
  ])
  await expect(page.locator('.sourcePane h2')).toHaveText('systemmsg-e.dat')
  await expect(page.locator('.row')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(/демо|demo/i)
  await toggle.click()
  await expect(page.locator('#dat-list [role=option]')).toHaveCount(78)
  await page.locator('.fileSearch input').fill('systemmsg')
  await expect(page.locator('#dat-list [role=option]')).toHaveCount(2)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveText('systemmsg-ru.dat')
  await expect(page.locator('.sourcePane h2')).toHaveText('systemmsg-ru.dat')
  await expect(page.locator('.sourcePane')).not.toContainText(/Только чтение|Сверка с оригиналом|SHA-256/)
  await expect(btn(page, 'Проверить копию')).toHaveCount(0)
  await expect(page.locator('input[aria-label="Check DAT"]')).toHaveCount(0)
  await page.locator('#catalog-search').fill('systemmsg')
  await expect(page.locator('button.catalogGrid')).toHaveCount(2)
  if (existsSync('public/originals/systemmsg-ru.dat')) {
    await expect(page.getByText(/Оригинал из каталога проверен/)).toBeVisible()
    const pending = page.waitForEvent('download')
    await btn(page, 'Скачать оригинал').click()
    const actual = await readFile(await (await pending).path())
    const filename = path.resolve('public/originals/systemmsg-ru.dat')
    expect(actual.equals(await readFile(filename))).toBe(true)
    await page.locator('button.catalogGrid').first().click()
    await expect(toggle).toHaveText('systemmsg-e.dat')
    await input(page).setInputFiles({
      name: 'armorgrp.dat',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('ActiveAnticheatCrypt'),
    })
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(toggle).toHaveText('systemmsg-e.dat')
  } else await expect(page.getByText(/только индекс/)).toBeVisible()
})

for (const [name, expected, updated] of [
  ['systemmsg-e.dat', 'You have been disconnected', 'You have been disconnected. DATelier test.'],
  ['systemmsg-ru.dat', 'Соединение с сервером', 'Соединение с сервером потеряно. Проверка DATelier.'],
] as const) {
  test(`open, edit and export an encrypted ${name} without changing its original`, async ({ page }) => {
    const originalPath = path.resolve('public/originals', name)
    test.skip(!existsSync(originalPath), 'Only the index is included in this build.')
    const original = await readFile(originalPath)
    await chooseFile(page, { name, mimeType: 'application/octet-stream', buffer: original })
    await expect(page.locator('#file-toggle')).toHaveText(name)
    await expect(page.locator('.sourcePane')).toHaveCount(0)
    await page.locator('#row-0').click()
    const chat = page.getByLabel('Сообщение в чате')
    await expect(chat).toHaveValue(new RegExp(expected))
    await chat.fill(updated)
    await page.getByLabel('Цвет', { exact: true }).fill('#123456')

    await btn(page, 'Скачать').click()
    const format = page.getByRole('combobox', { name: 'Формат', exact: true })
    await expect(format).toHaveValue('dat')
    await expect(format.locator('option:checked')).toContainText('GamekitData413')
    const pending = page.waitForEvent('download')
    await page.locator('dialog').getByRole('button', { name: 'Скачать', exact: true }).click()
    const downloaded = await pending
    expect(downloaded.suggestedFilename()).toBe(name)
    const encrypted = await readFile(await downloaded.path())
    expect(encrypted.subarray(0, 28).toString('utf16le')).toBe('GamekitData413')
    expect(encrypted.equals(original)).toBe(false)
    expect(await readFile(originalPath)).toEqual(original)

    await chooseFile(page, {
      name: downloaded.suggestedFilename(),
      mimeType: 'application/octet-stream',
      buffer: encrypted,
    })
    await expect(page.locator('#file-toggle')).toHaveText(downloaded.suggestedFilename())
    await page.locator('#row-0').click()
    await expect(chat).toHaveValue(updated)
    await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#123456')

    // An invalid copy of the same original must not be sent to the catalog or overwrite the editor.
    const corrupted = Buffer.from(original)
    corrupted[corrupted.length - 8] ^= 1
    await chooseFile(page, { name, mimeType: 'application/octet-stream', buffer: corrupted })
    await expect(page.getByRole('alert')).toContainText('GamekitData413')
    await page.keyboard.press('Escape')
    await expect(chat).toHaveValue(updated)
  })
}

test('a bundled SystemMsg original opens an independent encrypted editing session', async ({ page }) => {
  const name = 'systemmsg-e.dat'
  test.skip(
    !existsSync(path.resolve('public/originals', name)),
    'Only the index is included in this build.',
  )
  await expect(page.locator('.sourcePane h2')).toHaveText(name)
  await btn(page, 'Редактировать оригинал').click()
  await expect(page.locator('.sourcePane')).toHaveCount(0)
  await page.locator('#row-0').click()
  const chat = page.getByLabel('Сообщение в чате')
  await expect(chat).toHaveValue(/You have been disconnected/)
  await chat.fill('Independent editing session')

  await page.locator('#file-toggle').click()
  await page.locator('#dat-list').getByRole('option', { name, exact: true }).click()
  await expect(page.locator('.sourcePane h2')).toHaveText(name)
  await expect(btn(page, 'Скачать оригинал')).toBeEnabled()
  await page.locator('#file-toggle').click()
  await page.locator('.fileOption.local').filter({ hasText: name }).getByRole('option').click()
  await expect(chat).toHaveValue('Independent editing session')
  await btn(page, 'Скачать').click()
  await expect(page.getByRole('combobox', { name: 'Формат', exact: true })).toHaveValue('dat')
  await expect(page.locator('dialog select option:checked')).toContainText('GamekitData413')
})

test('invalid inputs never overwrite current data; add, search, remove, recover, language change', async ({
  page,
}) => {
  await editTable(page)
  await input(page).setInputFiles({
    name: 'invalid.dat',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  await page.keyboard.press('Escape')
  await btn(page, 'Добавить').click()
  await page.locator('dialog input').fill('1001')
  await expect(page.getByRole('alert')).toContainText('существует')
  await page.locator('dialog input').fill('50000')
  await page.locator('dialog button.primary').click()
  await page.getByLabel('Сообщение в чате').fill('Привет, $c1!')
  await page.keyboard.press('Control+k')
  await page.locator('#list-query').fill('50000')
  await expect(page.locator('button.record')).toHaveCount(1)
  await btn(page, 'Удалить').click()
  await page.locator('dialog .danger').click()
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await btn(page, 'Язык').click()
  await btn(page, 'English').click()
  await expect(page.getByLabel('Chat message')).toHaveValue('Привет, $c1!')
  await btn(page, 'Sound').click()
  await expect(page.getByLabel('Message sound')).toBeVisible()
  await btn(page, 'Parameters').click()
  await expect(page.getByLabel('UNK_0')).toBeVisible()
})
test('language flags follow the selection on desktop, after reload and on mobile', async ({ page }) => {
  const flag = page.locator('.lang .plain img')
  const ru = btn(page, 'Русский')
  const en = btn(page, 'English')
  await expect(flag).toBeVisible()
  await btn(page, 'Язык').click()
  for (const option of [ru, en]) {
    const icon = option.locator('img')
    await expect(icon).toBeVisible()
    await expect(icon).toHaveJSProperty('naturalWidth', 21)
  }
  const ruSrc = (await ru.locator('img').getAttribute('src'))!
  const enSrc = (await en.locator('img').getAttribute('src'))!
  expect(ruSrc).not.toBe(enSrc)
  await expect(flag).toHaveAttribute('src', ruSrc)
  await expect(ru).toHaveAttribute('aria-current', 'true')
  await en.click()
  await expect(flag).toHaveAttribute('src', enSrc)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.reload()
  await expect(flag).toBeVisible()
  await expect(flag).toHaveAttribute('src', enSrc)
  await btn(page, 'Language').click()
  await expect(en).toHaveAttribute('aria-current', 'true')
  await expect(en.locator('svg')).toBeVisible()
  await ru.click()
  await expect(flag).toHaveAttribute('src', ruSrc)
})

test('mobile navigation, color picker, sound and filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await chooseFile(page, table())
  await page.locator('.row').nth(3).click()
  await btn(page, 'Звук').click()
  await expect(btn(page, 'Слушать')).toBeDisabled()
  await expect(page.getByLabel('Звук сообщения')).toHaveValue('Bell')
  await btn(page, 'Основное').click()
  await expect(page.getByLabel('Палитра')).toBeVisible()
  await expect(positions(page)).toBeVisible()
  await expect(positions(page).getByRole('button')).toHaveCount(9)
  await btn(page, 'К списку').click()
  await btn(page, 'Фильтры').click()
  await page.getByLabel('Показать').selectOption('sound')
  await expect(page.locator('.records .dash')).toHaveCount(0)
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390)
})
test('changing files preserves each edit, selection and undo stack', async ({ page }) => {
  await editTable(page)
  const chat = page.getByLabel('Сообщение в чате')
  await chat.fill('Сохранить при переключении')
  await chooseFile(page, table('second.txt'))
  await expect(chat).toHaveValue('Сообщение 1000')
  await expect(btn(page, 'Отменить (Ctrl+Z)')).toBeDisabled()
  await page.keyboard.press('Control+p')
  await page.locator('#dat-list').getByRole('option', { name: 'systemmsg-ru.dat' }).click()
  await expect(page.locator('.sourcePane')).toBeVisible()
  await page.locator('#file-toggle').click()
  await page.locator('.fileOption.local').filter({ hasText: 'messages.txt' }).getByRole('option').click()
  await expect(chat).toHaveValue('Сохранить при переключении')
  await expect(page.locator('#row-1004')).toHaveAttribute('aria-selected', 'true')
  await btn(page, 'Отменить (Ctrl+Z)').click()
  await expect(chat).toHaveValue('Ваш уровень повышен!')
  await btn(page, 'Повторить (Ctrl+Y)').click()
  await page.locator('#file-toggle').click()
  await btn(page, 'Закрыть messages.txt').click()
  await btn(page, 'Закрыть без сохранения').click()
  await expect(page.locator('#file-toggle')).toHaveText('second.txt')
})
test('keyboard navigation in a large table does not mount every record', async ({ page }) => {
  await chooseFile(page, table('long.txt', 4200))
  const records = page.locator('.records')
  await records.press('End')
  await expect(page.locator('#row-5199')).toHaveAttribute('aria-selected', 'true')
  expect(await page.locator('.row').count()).toBeLessThan(80)
  await records.press('ArrowUp')
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Сообщение 5198')
  await records.press('Home')
  await expect(page.locator('#row-1000')).toBeVisible()
  await page.locator('#list-query').fill('4172')
  await expect(page.locator('.row')).toHaveCount(1)
  await page.locator('#list-query').press('Enter')
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Сообщение 4172')
})
test('position, variable substitution and chat are independent of stored placeholders', async ({
  page,
}) => {
  await editTable(page)
  const chat = page.getByLabel('Сообщение в чате')
  await chat.fill('Получено: $s1')
  await btn(page, 'Скопировать из чата').click()
  await btn(page, 'Значения переменных').click()
  await page.locator('.variables input').fill('128')
  await expect(page.locator('.floating')).toContainText('Получено: 128')
  await expect(page.locator('.bubble')).toContainText('Получено: 128')
  await expect(chat).toHaveValue('Получено: $s1')
  for (const [position, x, y] of [
    ['Верх слева', 0, 0],
    ['Центр', 0.5, 0.5],
    ['Низ справа', 1, 1],
  ] as const) {
    await positionButton(page, position).click()
    await expect(positionButton(page, position)).toHaveAttribute('aria-pressed', 'true')
    const frame = (await page.locator('.scene').boundingBox())!
    const text = (await page.locator('.floating').boundingBox())!
    expect(Math.abs((text.x - frame.x) / (frame.width - text.width) - x)).toBeLessThan(0.12)
    expect(Math.abs((text.y - frame.y) / (frame.height - text.height) - y)).toBeLessThan(0.12)
  }
  await positionButton(page, 'Выключено').click()
  await expect(page.locator('.floating')).toHaveCount(0)
  await expect(page.locator('.bubble')).toContainText('128')
})
test('creating and exporting a document never modifies the selected original', async ({ page }) => {
  await btn(page, 'Новый документ').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('High Five (Scryde)')
  await expect(dialog).toContainText('GamekitData413')
  await expect(dialog).not.toContainText(/Interlude|The Source of Flame/)
  await expect(dialog.getByRole('combobox')).toHaveCount(0)
  await btn(page, 'Создать').click()
  await expect(page.locator('.row')).toHaveCount(0)
  await btn(page, 'Добавить').click()
  await page.locator('dialog button.primary').click()
  await expect(page.getByLabel('Цвет', { exact: true })).toHaveValue('#B09B79')
  await expect(page.getByRole('slider')).toHaveValue('255')
  await page.getByLabel('Сообщение в чате').fill('Одна строка')
  const file = await exported(page, 'dat')
  expect(file.name).toBe('systemmsg-e.dat')
  expect(file.buffer.subarray(0, 28).toString('utf16le')).toBe('GamekitData413')
  await chooseFile(page, file)
  await expect(page.getByLabel('Сообщение в чате')).toHaveValue('Одна строка')
  await page.locator('#file-toggle').click()
  await page.locator('#dat-list').getByRole('option', { name: 'systemmsg-e.dat', exact: true }).click()
  await expect(page.locator('.sourcePane')).toBeVisible()
})

test('a same-name plain DAT stays separate from the catalog, is editable and reopens', async ({ page }) => {
  await editTable(page)
  const original = await exported(page, 'dat')
  await chooseFile(page, { ...original, name: 'systemmsg-ru.dat' })
  await page.locator('#row-1004').click()
  const text = page.getByLabel('Сообщение на экране')
  await text.fill('Обновлено: $s1')
  await page.locator('#file-toggle').click()
  await page.locator('.fileSearch input').fill('systemmsg-ru.dat')
  await expect(page.locator('#dat-list [role=option]')).toHaveCount(2)
  await page.locator('#dat-list').getByRole('option', { name: 'systemmsg-ru.dat', exact: true }).click()
  await expect(page.locator('.sourcePane h2')).toHaveText('systemmsg-ru.dat')
  await btn(page, 'Создать документ').click()
  await expect(page.getByLabel('Имя файла')).toHaveValue('systemmsg-ru.dat')
  await page.keyboard.press('Escape')
  await page.locator('#file-toggle').click()
  await page
    .locator('.fileOption.local')
    .filter({ hasText: 'systemmsg-ru.dat' })
    .getByRole('option')
    .click()
  await expect(text).toHaveValue('Обновлено: $s1')
  const file = await exported(page, 'dat')
  expect(file.name).toBe('systemmsg-ru.dat')
  expect(file.buffer.equals(original.buffer)).toBe(false)
  await chooseFile(page, file)
  await page.locator('#row-1004').click()
  await expect(text).toHaveValue('Обновлено: $s1')
})

test('export defaults to the exact original filename and changes only the extension for another format', async ({
  page,
}) => {
  const name = 'SYSTEMMSG-RU.DAT'
  await chooseFile(page, await comparisonDat(name, [blank(1)]))
  await btn(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Имя файла')).toHaveValue('SYSTEMMSG-RU')
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  expect((await pending).suggestedFilename()).toBe(name)
  expect((await exported(page, 'json')).name).toBe('SYSTEMMSG-RU.json')
  expect((await exported(page, 'txt')).name).toBe('SYSTEMMSG-RU.txt')
  await btn(page, 'Скачать').click()
  await dialog.getByLabel('Имя файла').fill('custom-copy')
  const renamed = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  expect((await renamed).suggestedFilename()).toBe('custom-copy.DAT')
})

test('editor and color field fit narrow screens, laptops and desktop', async ({ page }) => {
  await editTable(page)
  for (const width of [320, 375, 390, 600, 820, 821, 920, 1024, 1121, 1366, 1536, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator('.inspector')).toBeVisible()
    expect(
      await page.evaluate(() =>
        [
          document.body,
          ...document.querySelectorAll(
            '.top,.form,.colourPair,.toolbar,.panelHead,.colorGroup,.tabs,.triple,.status,.editorScroll,#hex',
          ),
        ]
          .filter((n) => n.scrollWidth > n.clientWidth + 1)
          .map((n) => n.id || n.className || n.tagName),
      ),
      'width ' + width,
    ).toEqual([])
  }
})
