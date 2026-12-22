import { expect, type Page } from '@playwright/test'

/** Select an explicitly empty table in the new-document dialog. The default
 * mode opens the immutable library copy, so synthetic tests must opt out. */
export async function chooseNewTable(page: Page, name: string, mode: 'empty' | 'original' = 'empty') {
  await page.getByRole('button', { name: 'Новый документ', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#catalog-search').fill(name)
  await dialog.locator('button.catalogGrid').filter({ hasText: name }).click()
  await dialog.getByRole('radio', { name: mode === 'empty' ? 'Пустая таблица' : 'Из оригинала' }).click()
  await expect(dialog.getByLabel('Имя файла')).toHaveValue(name)
  return dialog
}
