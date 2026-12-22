import { getStructuredProfile, type StructuredProfileId } from './structuredProfiles.ts'
import {
  sameStructured,
  normalizeStructuredDependencies,
  structuredKey,
  structuredValueEqual,
  validateStructuredRow,
  type StructuredRow,
} from './structuredTable.ts'
import type { Translate } from './model.ts'

/** Apply a validated immutable edit. Mutable identity fields (command aliases)
 * rekey the record atomically; fixed numeric keys cannot change in place. */
export function patchStructuredRecord(
  profile: StructuredProfileId,
  row: StructuredRow,
  patch: Partial<StructuredRow['values']>,
  existing: ReadonlyMap<string, StructuredRow>,
  t: Translate,
): StructuredRow {
  const descriptor = getStructuredProfile(profile)
  const values = normalizeStructuredDependencies(profile, {
    ...row.values,
    ...patch,
  } as StructuredRow['values'])
  for (const key of descriptor.keyFields) {
    if (!descriptor.editableKeyFields?.includes(key) && !structuredValueEqual(values[key], row.values[key]))
      throw Error(t('Ключ записи нельзя изменить.', 'The record key cannot be changed.'))
  }
  const id = structuredKey(profile, values)
  if (id !== row.id && existing.has(id))
    throw Error(t('Такая запись уже существует.', 'This record already exists.'))
  const next = { id, values }
  validateStructuredRow(next, profile, t)
  return sameStructured(row, next) ? row : next
}
