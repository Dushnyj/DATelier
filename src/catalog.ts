import items from './catalog.json'
import { originalNames, profileForFilename, profileLabel } from './profiles.ts'
import type { Translate } from './model.ts'

export type Original = (typeof items)[number]
// The asset index includes future formats, but the workspace exposes only implemented editors.
const supportedOriginalNames = new Set(originalNames)
const knownOriginalNames = new Set(items.map((item) => item.name.toLowerCase()))
export const unsupportedOriginalName = (name: string) =>
  knownOriginalNames.has(name.toLowerCase()) && !supportedOriginalNames.has(name.toLowerCase())
export const originals = items
  .filter((item) => supportedOriginalNames.has(item.name.toLowerCase()))
  .sort((a, b) => originalNames.indexOf(a.name.toLowerCase()) - originalNames.indexOf(b.name.toLowerCase()))
export function language(name: string) {
  return name.endsWith('-ru.dat') ? 'RU' : name.endsWith('-e.dat') ? 'EN' : '—'
}
export function prettySize(n: number) {
  return n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KB'
      : (n / 1048576).toFixed(2) + ' MB'
}
export function category(name: string, t: Translate) {
  const profile = profileForFilename(name)
  if (profile) return profileLabel(profile, t)
  if (/sound|music/i.test(name)) return t('Звуки', 'Sounds')
  if (/skill|henna|symbol|transform/i.test(name)) return t('Умения', 'Skills')
  if (/item|productname|recipe|icon|variation|optiondata|mantle|hair/i.test(name))
    return t('Предметы', 'Items')
  if (/npc|class|char|ride/i.test(name)) return t('Персонажи', 'Characters')
  if (/zone|castle|raid|map|vehicle|staticobject/i.test(name)) return t('Мир', 'World')
  return t('Система', 'System')
}
export async function checksum(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return Array.from(new Uint8Array(digest), (c) => c.toString(16).padStart(2, '0')).join('')
}
export async function originalFile(item: Original, t: Translate) {
  const url = new URL('originals/' + encodeURIComponent(item.name), document.baseURI)
  const response = await fetch(url, { cache: 'no-store', redirect: 'error' })
  if (!response.ok)
    throw Error(
      t(
        'В этой сборке оригинал недоступен. Откройте локальный файл.',
        'The original is unavailable in this build. Open a local file.',
      ),
    )
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length !== item.bytes || (await checksum(bytes)) !== item.sha256)
    throw Error(t('Копия не совпадает с каталогом.', 'File does not match the catalog.'))
  return new File([bytes], item.name)
}

export function download(blob: Blob, name: string) {
  const src = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = src
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(src), 30000)
}
