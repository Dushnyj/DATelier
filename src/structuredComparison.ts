import {
  compareRecordsBy,
  mergeRecordsBy,
  displayRecordKey,
  type RecordDifference,
} from './recordComparison.ts'
import {
  getStructuredProfile,
  structuredGroupLabels,
  type StructuredGroup,
  type StructuredField,
  type StructuredValue,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import {
  structuredValueEqual,
  normalizeStructuredOrdinals,
  structuredText,
  structuredFieldText,
  cloneStructuredValue,
  formatFloat32,
  isFloat32Value,
  type StructuredRow,
} from './structuredTable.ts'
import type { Translate } from './model.ts'
import type { ComparisonField, ComparisonValue } from './comparePresentation.ts'
import { modeLabel, terminatorLabel } from './textComparison.ts'

export type StructuredSetName = StructuredGroup
export type StructuredDifference = RecordDifference<StructuredRow, StructuredSetName>
type DetailField = Omit<ComparisonField, 'group'> & { group: StructuredSetName }
const groupOrder = Object.keys(structuredGroupLabels) as StructuredSetName[]
const groupFor = (field: StructuredField): StructuredSetName => field.group

function editableFields(profile: StructuredProfileId): StructuredField[] {
  const descriptor = getStructuredProfile(profile)
  // Numeric identity is immutable. A semantic alias may additionally have
  // codec metadata (ASCF mode/terminator) that can differ even when the exact
  // alias text, and therefore the key, is the same in both files.
  return descriptor.fields.filter(
    (f) => !descriptor.keyFields.includes(f.key) || descriptor.editableKeyFields?.includes(f.key),
  )
}
function groupedFields(profile: StructuredProfileId) {
  const fields = editableFields(profile)
  return new Map(groupOrder.map((group) => [group, fields.filter((f) => groupFor(f) === group)]))
}
export function structuredGroups(profile: StructuredProfileId): StructuredSetName[] {
  const fields = groupedFields(profile)
  return groupOrder.filter((group) => fields.get(group)?.length)
}
export function structuredComparisonLabels(
  profile: StructuredProfileId,
  t: Translate,
): Record<StructuredSetName, string> {
  const labels = Object.fromEntries(
    groupOrder.map((group) => [group, t(...structuredGroupLabels[group])]),
  ) as Record<StructuredSetName, string>
  for (const field of editableFields(profile)) {
    const label = field.groupLabel
    if (label) labels[groupFor(field)] = t(label[0], label[1])
  }
  return labels
}

export function diffStructured(
  base: StructuredRow[],
  other: StructuredRow[],
  groups: StructuredSetName[],
  profile: StructuredProfileId,
) {
  const fields = groupedFields(profile)
  const active = groups.filter((group) => fields.get(group)?.length)
  return compareRecordsBy(base, other, active, (a, b, group) =>
    fields.get(group)!.every((f) => structuredValueEqual(a.values[f.key], b.values[f.key])),
  )
}
export function mergeStructured(
  base: StructuredRow[],
  differences: StructuredDifference[],
  profile: StructuredProfileId,
) {
  const fields = groupedFields(profile)
  // Groups contain all dependent values. In particular a set's arrays,
  // independent raw counters and bonus descriptions move as one unit.
  return normalizeStructuredOrdinals(
    profile,
    mergeRecordsBy(
      base,
      differences,
      (old, other, groups) => {
        const values = { ...old.values }
        for (const group of groups)
          for (const field of fields.get(group) ?? [])
            values[field.key] = cloneStructuredValue(other.values[field.key])
        return { ...old, values }
      },
      (source) => ({
        ...source,
        values: Object.fromEntries(
          Object.entries(source.values).map(([key, value]) => [key, cloneStructuredValue(value)]),
        ),
      }),
    ),
  )
}

const isAscf = (value: StructuredValue): value is Extract<StructuredValue, { text: string }> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && 'text' in value
function rawText(value: StructuredValue): string {
  if (value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map((v) => structuredText(v)).join(' · ')
  if (isFloat32Value(value)) return formatFloat32(value)
  return value.text
}
function visibleNul(s: string) {
  return s.replaceAll('\0', '␀')
}
function visibleWhitespace(s: string) {
  return visibleNul(s)
    .replaceAll(' ', '·')
    .replaceAll('\t', '⇥')
    .replaceAll('\r', '␍')
    .replaceAll('\n', '↵\n')
}
function textValue(text: string, t: Translate, whitespace: boolean): ComparisonValue {
  if (!text) return { text: t('Пусто', 'Empty'), state: 'empty' }
  const showSpace = whitespace || !text.trim()
  const notes = [
    ...(showSpace ? [t('Пробелы ·, табуляция ⇥, новая строка ↵', 'Spaces ·, tab ⇥, new line ↵')] : []),
    ...(text.includes('\0') ? [t('␀ — NUL внутри текста', '␀ — NUL within text')] : []),
  ]
  return {
    text: showSpace ? visibleWhitespace(text) : visibleNul(text),
    detail: notes.join(' · ') || undefined,
  }
}
const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase()
const floatHex = (bits: number) => '0x' + bits.toString(16).padStart(8, '0').toUpperCase()
function valueFor(
  value: StructuredValue,
  field: StructuredField,
  t: Translate,
  whitespace = false,
): ComparisonValue {
  if (value === null) return { text: t('Не применяется', 'Not applicable'), state: 'empty' }
  if (isFloat32Value(value)) {
    return { text: formatFloat32(value), detail: 'FLOAT32 · ' + floatHex(value.bits) }
  }
  if (isAscf(value)) {
    const formatted = textValue(value.text, t, whitespace)
    const flags = `${modeLabel(value.mode)} · ${t('Терминатор', 'Terminator')}: ${terminatorLabel(value.terminated, t)}`
    return { ...formatted, detail: [flags, formatted.detail].filter(Boolean).join(' · ') }
  }
  if (Array.isArray(value)) {
    if (field.kind === 'rgb' && typeof value[0] === 'number') {
      const color = '#' + (value as number[]).map(hex).join('')
      return { text: color, detail: `RGB · ${value.join(' / ')}`, swatch: color }
    }
    if (field.kind === 'bytes')
      return { text: (value as number[]).map(hex).join(' '), detail: t('Байт: ', 'Bytes: ') + value.length }
    const encoding =
      (
        {
          intList: 'INT32',
          uintList: 'UINT32',
          byteList: 'BYTE',
          floatList: 'FLOAT32',
          tupleList: 'Tuple',
          unicodeList: 'UTF-16LE',
        } as Record<string, string>
      )[field.kind] ?? field.kind
    if (!value.length)
      return {
        text: t('Пустой список', 'Empty list'),
        state: 'empty',
        detail: t('Элементов: 0', 'Elements: 0') + ' · ' + encoding,
      }
    return {
      text: value
        .map(
          (v, i) =>
            `${i + 1}. ${field.kind === 'floatList' ? formatFloat32({ bits: v as number }) + ' · ' + floatHex(v as number) : JSON.stringify(v)}`,
        )
        .join('\n'),
      detail: t('Элементов: ', 'Elements: ') + value.length + ' · ' + encoding,
    }
  }
  if (typeof value === 'string') {
    const formatted = textValue(value, t, whitespace)
    return { ...formatted, detail: ['UTF-16LE', formatted.detail].filter(Boolean).join(' · ') }
  }
  return { text: String(value) }
}
function changed(field: StructuredField, item: StructuredDifference) {
  return (
    !item.base ||
    !item.other ||
    !structuredValueEqual(item.base.values[field.key], item.other.values[field.key])
  )
}
export function presentStructuredDifferences(
  item: StructuredDifference,
  profile: StructuredProfileId,
  t: Translate,
): DetailField[] {
  const missing = !item.base || !item.other
  const groups = missing ? structuredGroups(profile) : item.changes
  const fields = editableFields(profile)
  return fields
    .filter(
      (field) =>
        groups.includes(groupFor(field)) &&
        (missing ||
          changed(field, item) ||
          ['set', 'enchant', 'coordinates', 'categories'].includes(groupFor(field))),
    )
    .map((field) => {
      const a = item.base?.values[field.key],
        b = item.other?.values[field.key]
      const at = a === undefined ? undefined : rawText(a),
        bt = b === undefined ? undefined : rawText(b)
      const showWhitespace =
        at !== undefined && bt !== undefined && at !== bt && at.replace(/\s/g, '') === bt.replace(/\s/g, '')
      const render = (value: StructuredValue | undefined): ComparisonValue =>
        value === undefined
          ? { text: t('Запись отсутствует', 'Record absent'), state: 'missing' }
          : valueFor(value, field, t, showWhitespace)
      const label = t(field.label[0], field.label[1])
      return {
        key: field.key,
        group: groupFor(field),
        label: changed(field, item) ? label : `${label} (${t('без изменений', 'unchanged')})`,
        shortLabel: label,
        base: render(a),
        other: render(b),
      }
    })
}

export function structuredSearchFields(row: StructuredRow, profile?: StructuredProfileId): string[] {
  const visibleKeys = profile ? getStructuredProfile(profile).listKeyFields : undefined
  return [
    ...Object.entries(row.values).flatMap(([key, value]) => {
      if (isFloat32Value(value)) return [rawText(value), floatHex(value.bits)]
      // Numeric identifier/reference fields are searchable as IDs; an
      // unrelated reserved byte or numeric flag should not pollute ID search.
      return typeof value === 'number' && !visibleKeys?.includes(key) && !/^(?:id|nbr|.+_id)$/i.test(key)
        ? []
        : [rawText(value)]
    }),
    ...(row.id.startsWith('@') ? ['/' + displayRecordKey(row.id)] : []),
  ]
}
export function structuredSideDisplay(
  item: StructuredDifference,
  side: 'base' | 'other',
  profile: StructuredProfileId,
  t: Translate,
) {
  const row = item[side]!
  const descriptor = getStructuredProfile(profile)
  const mainValue = row.values[descriptor.summaryField]
  const summaryField = descriptor.fields.find((f) => f.key === descriptor.summaryField)!
  const mainText = structuredFieldText(summaryField, mainValue)
  const context = visibleNul(mainText) || t('Пусто', 'Empty')
  // Show declared list context separately per side. In particular a command
  // alias is its logical identity, not either repeated numeric routing field.
  const contextFields = descriptor.listKeyFields?.filter((key) => !descriptor.keyFields.includes(key))
  const listContext = contextFields?.length
    ? contextFields
        .map((key) => {
          const name =
            key === 'id'
              ? 'ID'
              : key === 'nbr'
                ? t('№', 'No.')
                : t(...(descriptor.fields.find((f) => f.key === key)?.label ?? [key, key]))
          return name + ': ' + rawText(row.values[key])
        })
        .join(' · ')
    : ''
  const textChanged =
    !!item.base &&
    !!item.other &&
    !structuredValueEqual(
      item.base.values[descriptor.summaryField],
      item.other.values[descriptor.summaryField],
    )
  if (!item.base || !item.other)
    return {
      context,
      summary: [
        listContext,
        item.base
          ? t('Только в рабочем файле', 'Working file only')
          : t('Новая запись целиком', 'Entire new record'),
      ]
        .filter(Boolean)
        .join(' · '),
      changedText: false,
    }
  const fields = editableFields(profile).filter(
    (field) => item.changes.includes(groupFor(field)) && changed(field, item),
  )
  let swatch: { color: string; opacity: number } | undefined
  const values = fields.flatMap((field) => {
    const value = row.values[field.key]
    const short = t(field.label[0], field.label[1])
    const before = item.base!.values[field.key],
      after = item.other!.values[field.key]
    const flags =
      isAscf(value) && isAscf(before) && isAscf(after)
        ? [
            before.mode !== after.mode ? modeLabel(value.mode) : '',
            before.terminated !== after.terminated ? 'NUL: ' + terminatorLabel(value.terminated, t) : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
    if (field.key === descriptor.summaryField) return flags ? [flags] : []
    if (contextFields?.includes(field.key)) return []
    const formatted = valueFor(value, field, t)
    if (formatted.swatch) swatch = { color: formatted.swatch, opacity: 1 }
    const full = formatted.text.replace(/\r?\n/g, ' ↵ ')
    const compact = full.length > 200 ? full.slice(0, 200) + '…' : full
    const bits = isFloat32Value(value) ? ' (' + floatHex(value.bits) + ')' : ''
    return [`${short}: ${compact}${bits}${flags ? ' · ' + flags : ''}`]
  })
  return {
    context,
    summary: [listContext, ...values].filter(Boolean).join(' · '),
    changedText: textChanged,
    swatch,
  }
}
export function structuredTransfersTranslation(
  profile: StructuredProfileId,
  groups: StructuredSetName[],
): boolean {
  return editableFields(profile).some(
    (f) =>
      groups.includes(groupFor(f)) &&
      (f.kind === 'ascf' || f.kind === 'unicode' || f.kind === 'unicodeList' || f.kind === 'tupleList'),
  )
}
