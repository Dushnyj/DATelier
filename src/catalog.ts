import { profileIds, profileForFilename, profileLabel, type ProfileId } from './profiles.ts'
import { getStructuredProfile, isStructuredProfile } from './structuredProfiles.ts'
import type { Translate } from './model.ts'

export interface SupportedFile {
  name: string
  profile: ProfileId
}

// A register of supported schemas, not an inventory of stored client files.
export const supportedFiles: SupportedFile[] = profileIds.flatMap((profile) => {
  const name = isStructuredProfile(profile) ? getStructuredProfile(profile).filename : undefined
  return (name ? [name] : [profile + '-e.dat', profile + '-ru.dat']).map((name) => ({ name, profile }))
})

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
