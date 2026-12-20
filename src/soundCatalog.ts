import catalog from './soundCatalog.json' with { type: 'json' }

export interface SoundEntry {
  id: string
  label: string
  preview?: string
}

// Original legacy editor's exact resource IDs, labels, and local preview paths.
export const soundCatalog = catalog as ReadonlyArray<Required<SoundEntry>>
const byId = new Map(soundCatalog.map((entry) => [entry.id.toLowerCase(), entry]))

function catalogEntry(id: string) {
  const key = id.toLowerCase()
  const [packageName, ...parts] = key.split('.')
  // Only for playback/label lookup: never change the raw ID saved into DAT.
  return byId.get(key) ?? byId.get(`${packageName}.${parts.join('_')}`)
}

export function soundPreviewPath(id: string) {
  return catalogEntry(id)?.preview
}

export function validSoundId(id: string, numeric: boolean) {
  return !numeric || id === '' || (/^[1-9]\d*$/.test(id) && Number(id) <= 4294967295)
}

export function soundEntries(
  selected: string,
  observed: readonly string[],
  imported: Iterable<string>,
  numeric: boolean,
): SoundEntry[] {
  const results = new Map<string, SoundEntry>([['', { id: '', label: '' }]])
  for (const id of [selected, ...observed, ...imported]) {
    if (results.has(id) || !validSoundId(id, numeric)) continue
    const known = numeric ? undefined : catalogEntry(id)
    // Keep official catalogue entries in their stable order while selecting them.
    if (known?.id === id) continue
    results.set(id, { id, label: known?.label ?? id, preview: known?.preview })
  }
  if (!numeric) {
    for (const entry of soundCatalog) {
      if (!results.has(entry.id)) results.set(entry.id, entry)
    }
  }
  return [...results.values()]
}
