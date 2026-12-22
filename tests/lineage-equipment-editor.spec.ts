import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { decodeLineage413, isLineage413 } from '../src/lineage413.ts'
import {
  createStructuredRow,
  normalizeStructuredDependencies,
  readStructuredTable,
  type StructuredRow,
} from '../src/structuredTable.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const inspector = (page: Page) => page.locator('.structuredInspector')
const field = (page: Page, key: string) => inspector(page).locator(`[data-field="${key}"]`)
const array = (page: Page, key: string) => field(page, key).locator('.structuredArray')
const entries = (page: Page, key: string) => array(page, key).locator('.structuredArrayRow')

async function open(page: Page, name: string, id: string, count: number) {
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: name }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
  const dictionary = page.locator('.structuredDictionary')
  const selected = dictionary.getByRole('option', { selected: true })
  await expect(selected).toHaveAttribute('aria-setsize', String(count), { timeout: 90000 })
  if ((await selected.getAttribute('data-record-key')) !== id) {
    await dictionary.locator('#list-query').fill(id)
    await dictionary.locator(`[data-record-key="${id}"]`).click()
    await expect(selected).toHaveAttribute('data-record-key', id)
  }
}

async function tab(page: Page, name: string) {
  await inspector(page).getByRole('button', { name, exact: true }).click()
}

test('Armor model tabs and editable MTX3 tuples keep grouped resources', async ({ page }) => {
  test.setTimeout(120000)
  await open(page, 'armorgrp.dat', '21', 6664)
  await tab(page, 'Люди')
  const list = array(page, 'm_HumnFigh_add_mesh')
  await expect(list).toHaveAttribute('data-count', '1')
  await expect(entries(page, 'm_HumnFigh_add_mesh').first().getByRole('textbox').nth(2)).toHaveValue('255')
  await list.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(list).toHaveAttribute('data-count', '2')
  const added = entries(page, 'm_HumnFigh_add_mesh').last().getByRole('textbox')
  await added.nth(0).fill('DATelier.Mesh')
  await added.nth(1).fill('123')
  await added.nth(2).fill('45')
  await tab(page, 'Эльфы')
  await expect(field(page, 'f_DarkElf_mesh')).toBeVisible()
  await tab(page, 'Люди')
  await expect(added.nth(0)).toHaveValue('DATelier.Mesh')
  await expect(added.nth(1)).toHaveValue('123')
  await expect(added.nth(2)).toHaveValue('45')
  await inspector(page).getByRole('button', { name: 'Восстановить исходную запись', exact: true }).click()
  await expect(list).toHaveAttribute('data-count', '1')
})

test('Weapon mesh paired rows activate B-side fields and download standard 413 DAT', async ({ page }) => {
  test.setTimeout(240000)
  await open(page, 'weapongrp.dat', '1', 5887)
  await tab(page, 'Геометрия')
  const meshes = array(page, 'wpn_mesh')
  await expect(meshes).toHaveAttribute('data-count', '1')
  await expect(field(page, 'effB')).toHaveCount(0)
  await meshes.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(meshes).toHaveAttribute('data-count', '2')
  const newMesh = entries(page, 'wpn_mesh').last().getByRole('textbox')
  await newMesh.nth(0).fill('DATelier.WeaponMesh')
  await newMesh.nth(1).fill('777')
  await field(page, 'effB').getByRole('textbox').fill('DATelier.WeaponEffect')
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const downloading = page.waitForEvent('download', { timeout: 120000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('weapongrp.dat')
  const saved = await readFile(await download.path())
  expect(isLineage413(saved)).toBe(true)
  const rows = readStructuredTable(await decodeLineage413(saved), 'weapongrp', t)
  expect(rows).toHaveLength(5887)
  expect(rows[0].values.wpn_mesh).toEqual([
    ['GamekitWeapons.small_sword_m00_wp', 1],
    ['DATelier.WeaponMesh', 777],
  ])
  expect(rows[0].values.effB).toBe('DATelier.WeaponEffect')
  expect(rows[0].values.junk1B).toEqual([0, 0, 0, 0, 0])
  await meshes.getByRole('button', { name: 'Удалить элемент 2', exact: true }).click()
  await expect(meshes).toHaveAttribute('data-count', '1')
  await expect(field(page, 'effB')).toHaveCount(0)
})

test('NPC editor shows and hides raid boss effect fields based on physical flag', async ({ page }) => {
  test.setTimeout(120000)
  await open(page, 'Npcgrp.dat', '32', 11503)
  await tab(page, 'Внешний вид')
  const flag = field(page, 'rb_effect_on').getByRole('textbox')
  await expect(flag).toHaveValue('0')
  await expect(field(page, 'rb_effect')).toHaveCount(0)
  await flag.fill('1')
  await field(page, 'rb_effect').getByRole('textbox').fill('DATelier.RaidEffect')
  await expect(field(page, 'rb_effect_fl')).toBeVisible()
  await flag.fill('0')
  await expect(field(page, 'rb_effect')).toHaveCount(0)
  await expect(field(page, 'rb_effect_fl')).toHaveCount(0)
  await tab(page, 'Ресурсы')
  await expect(field(page, 'icon').getByRole('textbox')).toHaveValue('ScrydeIcon.target_mob_fairies')
})

test('Weapon comparison presents inactive fields and transfers the linked model group atomically', async ({
  page,
}) => {
  const base = createStructuredRow('weapongrp', [17])
  const donor = {
    ...base,
    values: normalizeStructuredDependencies('weapongrp', {
      ...base.values,
      weight: 99,
      wpn_mesh: [
        ['Test.First', 1],
        ['Test.Second', 2],
      ],
      effB: 'Test.Effect',
    }),
  }
  const project = (name: string, row: StructuredRow) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ datelier: 1, profile: 'weapongrp', container: 'Lineage2Ver413', rows: [row] }),
    ),
  })
  await page.goto('./')
  await page.locator('input[aria-label="SystemMsg"]').setInputFiles(project('weapongrp.json', base))
  await expect(inspector(page)).toBeVisible()
  await button(page, 'Сравнить').click()
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Открыть второй файл').click()
  await (await chooser).setFiles(project('weapongrp-source.json', donor))
  const filters = page.getByRole('group', { name: 'Группы сравнения и переноса' })
  await filters.getByRole('button', { name: 'Основное', exact: true }).click()
  const row = page.locator('.compare-row[data-id="17"]')
  await row.locator('[data-side="base"]').click()
  const detail = page.getByRole('dialog')
  await expect(detail.locator('[data-field="effB"] [data-side="base"]')).toContainText('Не применяется')
  await expect(detail.locator('[data-field="effB"] [data-side="other"]')).toContainText('Test.Effect')
  await page.keyboard.press('Escape')
  await row.getByRole('checkbox').check()
  await button(page, 'Перенести (1)').click()
  await button(page, 'Применить').click()
  await button(page, 'Редактор').click()
  await expect(field(page, 'weight').getByRole('textbox')).toHaveValue('0')
  await tab(page, 'Геометрия')
  await expect(array(page, 'wpn_mesh')).toHaveAttribute('data-count', '2')
  await expect(field(page, 'effB').getByRole('textbox')).toHaveValue('Test.Effect')
  await button(page, 'Отменить (Ctrl+Z)').click()
  await expect(array(page, 'wpn_mesh')).toHaveAttribute('data-count', '1')
  await expect(field(page, 'effB')).toHaveCount(0)
})
