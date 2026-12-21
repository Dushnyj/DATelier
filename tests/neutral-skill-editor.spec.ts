import { test, expect, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { decodeGamekit413WithProfile } from '../src/gamekit413.ts'
import { readStructuredTable } from '../src/structuredTable.ts'
import { getStructuredProfile, type StructuredProfileId } from '../src/structuredProfiles.ts'

const t = (_ru: string, en: string) => en
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.locator('.structuredInspector')
const table = (page: Page) => page.locator('.structuredDictionary')
const field = (page: Page, key: string) => editor(page).locator(`[data-field="${key}"]`)
const record = (page: Page, key: string) => table(page).locator(`[data-record-key="${key}"]`)

async function open(page: Page, profile: StructuredProfileId) {
  const filename = getStructuredProfile(profile).filename!
  const { payload, crcProfile } = await decodeGamekit413WithProfile(
    await readFile('public/originals/' + filename),
  )
  const rows = readStructuredTable(payload, profile, t)
  await page.goto('./')
  await page.locator('button.catalogGrid').filter({ hasText: filename }).click()
  await page.getByText('Оригинал из каталога проверен').waitFor()
  await button(page, 'Редактировать оригинал').click()
  await expect(table(page).getByRole('option', { selected: true })).toHaveAttribute(
    'aria-setsize',
    String(rows.length),
    { timeout: 15_000 },
  )
  await expect(table(page).getByRole('option', { selected: true })).toHaveAttribute(
    'data-record-key',
    rows[0].id,
  )
  return { rows, crcProfile }
}

async function download(page: Page, profile: StructuredProfileId) {
  await button(page, 'Скачать').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox', { name: 'Формат', exact: true }).selectOption('dat')
  const pending = page.waitForEvent('download', { timeout: 100_000 })
  await dialog.getByRole('button', { name: 'Скачать', exact: true }).click()
  const decoded = await decodeGamekit413WithProfile(await readFile(await (await pending).path()))
  assert.equal(decoded.crcProfile, getStructuredProfile(profile).crcProfile)
  return readStructuredTable(decoded.payload, profile, t)
}

test('SkillGrp: signed parameters and resource tab keep 73,049 level-specific records on encrypted export', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { rows } = await open(page, 'skillgrp')
  expect(rows).toHaveLength(73049)
  await expect(field(page, 'cast_range').locator('input')).toHaveValue('40')
  await field(page, 'cast_range').locator('input').fill('-7')
  await editor(page).getByRole('button', { name: 'Ресурсы', exact: true }).click()
  await expect(field(page, 'animation').locator('textarea')).toHaveValue('Mix05')
  await field(page, 'animation').locator('textarea').fill('Animation.Test')
  const edited = await download(page, 'skillgrp')
  assert.deepEqual(
    edited,
    rows.map((row, i) =>
      i ? row : { ...row, values: { ...row.values, cast_range: -7, animation: 'Animation.Test' } },
    ),
  )
})

test('SkillSoundGrp: edit only the second identical occurrence of skill 8:1 in cast sounds', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { rows } = await open(page, 'skillsoundgrp')
  await table(page).locator('#list-query').fill('8:1:2')
  await expect(table(page).getByRole('option')).toHaveCount(1)
  const target = record(page, '8:1:2')
  await target.click()
  await expect(target).toHaveAttribute('aria-selected', 'true')
  expect(await target.locator('.keyColumn').allTextContents()).toEqual(['8', '1', '2'])
  await editor(page).getByRole('button', { name: 'Применение', exact: true }).click()
  await expect(field(page, 'spelleffect_sound_1').locator('textarea')).toHaveValue(
    'SkillSound3.focus_sonic_cast',
  )
  await field(page, 'spelleffect_sound_1').locator('textarea').fill('SkillSound.Test')
  const edited = await download(page, 'skillsoundgrp')
  assert.deepEqual(
    edited,
    rows.map((row) =>
      row.id !== '8:1:2'
        ? row
        : { ...row, values: { ...row.values, spelleffect_sound_1: 'SkillSound.Test' } },
    ),
  )
})

test('SkillSoundSource: fixed nine UINT values are editable but cannot be resized', async ({ page }) => {
  const { rows } = await open(page, 'skillsoundsource')
  const values = field(page, 'source_values').locator('.structuredArray')
  await expect(values).toHaveAttribute('data-count', '9')
  const inputs = values.locator('.structuredArrayRow input')
  await expect(inputs).toHaveCount(9)
  await expect(values.locator('button:enabled').filter({ hasText: /^Элемент$/ })).toHaveCount(0)
  await expect(values.locator('button[aria-label^="Удалить элемент"]:enabled')).toHaveCount(0)
  await inputs.first().fill('4294967295')
  const edited = await download(page, 'skillsoundsource')
  assert.deepEqual(
    edited,
    rows.map((row, i) =>
      i ? row : { ...row, values: { ...row.values, source_values: [0xffffffff, 2, 2, 1, 2, 2, 1, 2, 2] } },
    ),
  )
})

test('MusicInfo: zero ID and a resized UNICODE track list survive encrypted export', async ({ page }) => {
  const { rows } = await open(page, 'musicinfo')
  const list = field(page, 'str').locator('.structuredArray')
  await expect(list).toHaveAttribute('data-count', '3')
  await list.getByRole('button', { name: 'Элемент', exact: true }).click()
  await expect(list).toHaveAttribute('data-count', '4')
  await list.locator('.structuredArrayRow textarea').last().fill('Music.Test')
  const edited = await download(page, 'musicinfo')
  assert.deepEqual(
    edited,
    rows.map((row, i) =>
      i ? row : { ...row, values: { ...row.values, str: ['INTRO', 'OUTRO', 'S20_F', 'Music.Test'] } },
    ),
  )
})

for (const [profile, key, initial] of [
  ['mobskillanimgrp', 'seq_name', 'spatk01_2hs_morc'],
  ['shortcutalias', 'sCommand', 'SetPrevChatType'],
  ['entereventgrp', 'effect_name', 'GamekitEffect.e_u011_b'],
] as const) {
  test(`${profile}: opens the actual neutral filename and displays original resources`, async ({
    page,
  }) => {
    await open(page, profile)
    await expect(field(page, key).locator('textarea')).toHaveValue(initial)
  })
}
