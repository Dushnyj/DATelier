import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const header =
  'id\tUNK_0\tmessage\tgroup\trgba[0]\trgba[1]\trgba[2]\trgba[3]\titem_sound\tsys_msg_ref\tUNK_1[0]\tUNK_1[1]\tUNK_1[2]\tUNK_1[3]\tUNK_1[4]\tsub_msg\ttype'
const row =
  '0\t1\tu,Test\\0\t2\t79\t9B\tB0\tFF\ta,InterfaceSound.click_01\\0\ta,\t0\t0\t3\t0\t0\ta,\ta,system\\0'

test('real bundled sound can be searched and previewed without assigning it; local files remain supported', async ({
  page,
}) => {
  // Observe actual browser audio elements and playback; no playback/network stub.
  await page.addInitScript(() => {
    const NativeAudio = window.Audio
    const media: HTMLAudioElement[] = []
    Object.defineProperty(window, '__testSoundPlayers', { value: media })
    const observe = function (src?: string) {
      const element = src === undefined ? new NativeAudio() : new NativeAudio(src)
      media.push(element)
      return element
    }
    window.Audio = observe as unknown as typeof Audio
  })
  await page.goto('./')
  await page.locator('input[aria-label="SystemMsg"]').setInputFiles({
    name: 'sounds.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from([header, row].join('\n')),
  })
  await page.locator('#row-0').click()
  await page.getByRole('button', { name: 'Звук', exact: true }).click()
  await expect(page.locator('.preview')).toHaveCount(0)
  const field = page.getByLabel('Звук сообщения')
  const search = page.getByLabel('Поиск звуков')
  await expect(field).toHaveValue('InterfaceSound.click_01')
  await expect(page.getByRole('button', { name: 'Слушать', exact: true })).toBeEnabled()
  await expect(page.locator('.sound-item')).toHaveCount(521)

  const candidate = 'ItemSound.quest_fanfare_1'
  await search.fill(candidate)
  await expect(page.locator('.sound-item')).toHaveCount(1)
  const request = page.waitForResponse((response) =>
    response.url().endsWith('/ItemSound/quest_fanfare_1.mp3'),
  )
  await page.getByRole('button', { name: 'Прослушать ' + candidate, exact: true }).click()
  expect((await request).ok()).toBe(true)
  const state = () =>
    page.evaluate(() => {
      const player = (
        window as unknown as { __testSoundPlayers: HTMLAudioElement[] }
      ).__testSoundPlayers.at(-1)
      return player
        ? { time: player.currentTime, paused: player.paused, src: player.getAttribute('src') }
        : null
    })
  await expect.poll(async () => (await state())?.time ?? 0).toBeGreaterThan(0)
  await expect(field).toHaveValue('InterfaceSound.click_01')
  await page.getByRole('button', { name: 'Остановить ' + candidate, exact: true }).click()
  await expect.poll(async () => (await state())?.paused).toBe(true)
  await expect.poll(async () => (await state())?.src).toBeNull()
  await page.locator('.sound-choice').click()
  await expect(field).toHaveValue(candidate)

  await field.fill('CustomSound.unknown')
  await search.fill('CustomSound.unknown')
  await expect(page.locator('.sound-choice')).toContainText('Без записи')
  await expect(page.getByRole('button', { name: 'Слушать', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Убрать звук' }).click()
  await expect(field).toHaveValue('')
  await page.getByLabel('Audio', { exact: true }).setInputFiles({
    name: 'LocalCustom.mp3',
    mimeType: 'audio/mpeg',
    buffer: await readFile(
      new URL('../public/sound-previews/ItemSound/quest_fanfare_1.mp3', import.meta.url),
    ),
  })
  await expect(field).toHaveValue('LocalCustom')
  await page.getByRole('button', { name: 'Слушать', exact: true }).click()
  await expect.poll(async () => (await state())?.time ?? 0).toBeGreaterThan(0)
  expect((await state())?.src).toMatch(/^blob:/)
  await page.getByRole('button', { name: 'Основное', exact: true }).click()
  await expect(page.locator('.preview')).toBeVisible()
  await expect.poll(async () => (await state())?.paused).toBe(true)
  await expect.poll(async () => (await state())?.src).toBeNull()
})
