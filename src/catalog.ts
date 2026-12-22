import originalIndex from './originals.json' with { type: 'json' }
import { profileIds, profileForFilename, profileLabel, type ProfileId } from './profiles.ts'
import { getStructuredProfile, isStructuredProfile } from './structuredProfiles.ts'
import type { GamekitCrcProfile } from './gamekit413.ts'
import type { Translate } from './model.ts'

export interface SupportedFile {
  name: string
  profile: ProfileId
}

export interface OriginalFile extends SupportedFile {
  bytes: number
  sha256: string
  crcProfile: GamekitCrcProfile
}

// The manifest's basename is canonical (the website is case-sensitive). Keep
// profile order from the schema register, rather than the manifest's ordering.
const indexByName = new Map(originalIndex.map((entry) => [entry.name.toLowerCase(), entry]))
export const originalFiles: OriginalFile[] = profileIds.flatMap((profile) => {
  const name = isStructuredProfile(profile) ? getStructuredProfile(profile).filename : undefined
  return (name ? [name] : [profile + '-e.dat', profile + '-ru.dat']).map((name) => {
    const entry = indexByName.get(name.toLowerCase())
    if (!entry || profileForFilename(entry.name) !== profile) throw Error('Missing original: ' + name)
    return { ...entry, profile, crcProfile: entry.crcProfile as GamekitCrcProfile }
  })
})
export const supportedFiles: SupportedFile[] = originalFiles.map(({ name, profile }) => ({ name, profile }))
const originalByName = new Map(originalFiles.map((entry) => [entry.name.toLowerCase(), entry]))
const originalsBySize = new Map<number, OriginalFile[]>()
for (const entry of originalFiles) {
  const entries = originalsBySize.get(entry.bytes) ?? []
  entries.push(entry)
  originalsBySize.set(entry.bytes, entries)
}

export function language(name: string) {
  const normalized = name.toLowerCase()
  return normalized.endsWith('-ru.dat') ? 'RU' : normalized.endsWith('-e.dat') ? 'EN' : '—'
}
export function category(name: string, t: Translate) {
  const profile = profileForFilename(name)
  return profile ? profileLabel(profile, t) : t('Система', 'System')
}
export function preferredFilename(profile: ProfileId, sourceName: string) {
  const options = supportedFiles.filter((entry) => entry.profile === profile)
  const locale = /-ru(?:[.\-]|$)/i.test(sourceName) ? 'RU' : 'EN'
  return (options.find((entry) => language(entry.name) === locale) ?? options[0]).name
}

async function sha256(data: BufferSource) {
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Recognize an exact copy of a known original without any network request.
 * A matching fingerprint identifies a schema, not a preferred output name.
 * Identical content shared across different schemas must remain ambiguous. */
export async function originalProfileForBytes(data: Uint8Array): Promise<ProfileId | undefined> {
  const candidates = originalsBySize.get(data.byteLength)
  if (!candidates || !globalThis.crypto?.subtle) return undefined
  const fingerprint = await sha256(new Uint8Array(data))
  const profiles = new Set(
    candidates.filter((entry) => entry.sha256 === fingerprint).map((entry) => entry.profile),
  )
  return profiles.size === 1 ? [...profiles][0] : undefined
}

/** Read only a listed original, on an explicit Create request. File data is
 * never fetched during startup or local-file detection. The editor receives a
 * private File copy; the immutable published source remains unchanged. */
export async function originalFile(name: string, t: Translate, signal?: AbortSignal): Promise<File> {
  const entry = originalByName.get(name.toLowerCase())
  if (!entry) throw Error(t('Неизвестный оригинал DAT.', 'Unknown DAT original.'))
  if (!globalThis.crypto?.subtle)
    throw Error(
      t(
        'Проверка SHA-256 недоступна. Откройте сайт через HTTPS.',
        'SHA-256 is unavailable. Open the site over HTTPS.',
      ),
    )
  const response = await fetch('./originals/' + encodeURIComponent(entry.name), {
    cache: 'no-cache',
    credentials: 'same-origin',
    redirect: 'error',
    signal,
  })
  if (!response.ok)
    throw Error(t('Не удалось загрузить оригинал: ', 'Could not load original: ') + entry.name)
  const data = await response.arrayBuffer()
  if (data.byteLength !== entry.bytes || (await sha256(data)) !== entry.sha256)
    throw Error(
      t(
        'Контрольная сумма оригинала не совпадает. Обновите страницу и повторите попытку.',
        'The original checksum does not match. Refresh the page and try again.',
      ),
    )
  signal?.throwIfAborted()
  return new File([data], entry.name, { type: 'application/octet-stream' })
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
