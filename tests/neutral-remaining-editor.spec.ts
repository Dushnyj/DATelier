import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable, structuredFieldText } from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
async function open(page: Page, profile: StructuredProfileId) {
  const schema = getStructuredProfile(profile)
  const { payload } = await decodeGamekit413WithProfile(
    await readFile(`public/originals/${schema.filename}`),
  )
  const rows = readStructuredTable(payload, profile, t)
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: schema.filename! }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await page.getByRole('button', { name: 'Редактировать оригинал', exact: true }).click()
  const selected = page.locator('.structuredDictionary').getByRole('option', { selected: true })
  await expect(selected).toHaveAttribute('aria-setsize', String(rows.length))
  await expect(selected).toHaveAttribute('data-record-key', rows[0].id)
  return { schema, rows, selected, inspector: page.locator('.structuredInspector') }
}
for (const [profile, key] of [
  ['exceptionminimapdata', 'name'],
  ['goodsicon', 'icon'],
  ['posteffectdata', 'name'],
  ['sceneplayerdata', 'str'],
] as const) {
  test(`${profile}: actual file opens with all rows and exact original text`, async ({ page }) => {
    const { schema, rows, inspector } = await open(page, profile)
    const expected = structuredFieldText(
      schema.fields.find((f) => f.key === key)!,
      rows[0].values[key],
    )
    await expect(inspector.locator(`[data-field="${key}"] textarea`)).toHaveValue(
      expected.replace(/\r\n?/g, '\n'),
    )
  })
}

test('RideData: fixed 119 FLOAT32 words can be paged without resizing', async ({ page }) => {
  const { inspector } = await open(page, 'ridedata')
  const list = inspector.locator('[data-field="floats"] .structuredArray')
  await expect(list).toHaveAttribute('data-count', '119')
  await expect(list.getByRole('button', { name: 'Элемент', exact: true })).toHaveCount(0)
  await list.getByRole('button', { name: 'Следующие элементы' }).click()
  await expect(list.locator('.structuredArrayRow').first()).not.toHaveAttribute('data-entry-index', '0')
  await expect(list.locator('.structuredFloatHex').first()).toHaveValue(/^[0-9A-F]{8}$/)
})

test('HairAccessoryLocGrp: Unicode resource identity and exact float arrays', async ({ page }) => {
  const { rows, inspector, selected } = await open(page, 'hairaccessorylocgrp')
  await expect(selected).toContainText(String(rows[0].values.name))
  const list = inspector.locator('[data-field="floats_1"] .structuredArray')
  await expect(list).toHaveAttribute('data-count', '3')
  await expect(list.locator('.structuredFloatHex')).toHaveCount(3)
})

test('VehiclePartsGrp: fixed sound slots and dynamic texture lists', async ({ page }) => {
  const { inspector } = await open(page, 'vehiclepartsgrp')
  await inspector.getByRole('button', { name: 'Звуки', exact: true }).click()
  await expect(inspector.locator('[data-field="sounds"] .structuredArray')).toHaveAttribute(
    'data-count',
    '5',
  )
  await expect(
    inspector
      .locator('[data-field="sounds"] .structuredArray')
      .getByRole('button', { name: 'Элемент', exact: true }),
  ).toHaveCount(0)
  await inspector.getByRole('button', { name: 'Ресурсы', exact: true }).click()
  await expect(inspector.locator('[data-field="mshtex_tex"] .structuredArray')).toBeVisible()
})

test('SkillSoundGrp: duplicating and deleting an occurrence keeps the physical duplicate records editable', async ({
  page,
}) => {
  const profile = 'skillsoundgrp'
  const { rows, inspector } = await open(page, profile)
  const table = page.locator('.structuredDictionary')
  const byKey = (id: string) => table.locator(`[data-record-key="${id}"]`)
  await table.locator('#list-query').fill('8:1:2')
  await byKey('8:1:2').click()
  await inspector.getByRole('button', { name: 'Дублировать', exact: true }).click()
  const add = page.getByRole('dialog', { name: 'Дублировать запись' })
  await expect(add).toContainText('Порядковый номер вхождения определяется автоматически')
  await add.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(table.getByRole('option', { selected: true })).toHaveAttribute('data-record-key', '8:1:3')
  await inspector.getByRole('button', { name: 'Применение', exact: true }).click()
  await inspector.locator('[data-field="spelleffect_sound_1"] textarea').fill('Occurrence.Test')
  await table.locator('#list-query').fill('8:1:1')
  await byKey('8:1:1').click()
  await inspector.getByRole('button', { name: 'Удалить', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
  await table.locator('#list-query').fill('8:1:2')
  await byKey('8:1:2').click()
  await expect(inspector.locator('[data-field="spelleffect_sound_1"] textarea')).toHaveValue(
    'Occurrence.Test',
  )
  await page.getByRole('button', { name: 'Скачать', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const download = page.waitForEvent('download', { timeout: 90000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const { payload } = await decodeGamekit413WithProfile(await readFile(await (await download).path()))
  const reopened = readStructuredTable(payload, profile, t)
  expect(reopened).toHaveLength(rows.length)
  const occurrences = reopened.filter((row) => row.values.skill_id === 8 && row.values.skill_level === 1)
  expect(occurrences.map((row) => row.id)).toEqual(['8:1:1', '8:1:2'])
  expect(occurrences[1].values.spelleffect_sound_1).toBe('Occurrence.Test')
})

for (const [profile, key] of [
  ['hairaccessorylocgrp', 'floats_1'],
  ['mantleexception', 'entries'],
] as const) {
  test(`${profile}: nested editor fits mobile viewport`, async ({ page }) => {
    const { selected, inspector } = await open(page, profile)
    await page.setViewportSize({ width: 390, height: 844 })
    await selected.click()
    await expect(inspector).toBeVisible()
    const list = inspector.locator(`[data-field="${key}"] .structuredArray`)
    await expect(list).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const bounds = await list.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
  })
}
