import { compareRecordsBy, mergeRecordsBy, type RecordDifference } from './recordComparison.ts'
import {
  getStructuredProfile,
  structuredGroupLabels,
  type StructuredGroup,
  type StructuredField,
  type StructuredValue,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import { structuredValueEqual, cloneStructuredValue, type StructuredRow } from './structuredTable.ts'
import type { Translate } from './model.ts'
import type { ComparisonField, ComparisonValue } from './comparePresentation.ts'
import { modeLabel, terminatorLabel } from './textComparison.ts'

export type StructuredSetName = StructuredGroup
export type StructuredDifference = RecordDifference<StructuredRow, StructuredSetName>
type DetailField = Omit<ComparisonField, 'group'> & { group: StructuredSetName }
const groupOrder: StructuredSetName[] = ['basic', 'description', 'set', 'enchant', 'advanced']
const groupFor = (field: StructuredField): StructuredSetName => field.group

function editableFields(profile: StructuredProfileId): StructuredField[] {
  const descriptor = getStructuredProfile(profile)
  // Keys are displayed by the shared list and never transferred independently.
  return descriptor.fields.filter((f) => !descriptor.keyFields.includes(f.key))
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
  const labels = {
    basic: t(...structuredGroupLabels.basic),
    description: t(...structuredGroupLabels.description),
    set: t(...structuredGroupLabels.set),
    enchant: t(...structuredGroupLabels.enchant),
    advanced: t(...structuredGroupLabels.advanced),
  }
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
  return mergeRecordsBy(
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
  )
}

const isAscf = (value: StructuredValue): value is Extract<StructuredValue, { text: string }> =>
  typeof value === 'object' && !Array.isArray(value)
function rawText(value: StructuredValue): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.join(' · ')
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
function valueFor(
  value: StructuredValue,
  field: StructuredField,
  t: Translate,
  whitespace = false,
): ComparisonValue {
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
    if (!value.length)
      return {
        text: t('Пустой список', 'Empty list'),
        state: 'empty',
        detail: t('Элементов: 0', 'Elements: 0') + ' · UTF-16LE',
      }
    return {
      text: value.map((v, i) => `${i + 1}. ${JSON.stringify(v)}`).join('\n'),
      detail: t('Элементов: ', 'Elements: ') + value.length + ' · UTF-16LE',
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
        (missing || changed(field, item) || groupFor(field) === 'set' || groupFor(field) === 'enchant'),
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

export function structuredSearchFields(row: StructuredRow): string[] {
  return Object.values(row.values).flatMap((value) => (typeof value === 'number' ? [] : [rawText(value)]))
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
  const mainText = rawText(mainValue)
  const context = visibleNul(mainText) || t('Пусто', 'Empty')
  const textChanged =
    !!item.base &&
    !!item.other &&
    rawText(item.base.values[descriptor.summaryField]) !==
      rawText(item.other.values[descriptor.summaryField])
  if (!item.base || !item.other)
    return {
      context,
      summary: item.base
        ? t('Только в рабочем файле', 'Working file only')
        : t('Новая запись целиком', 'Entire new record'),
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
      isAscf(value) &&
      isAscf(before) &&
      isAscf(after) &&
      (before.mode !== after.mode || before.terminated !== after.terminated)
        ? `${modeLabel(value.mode)} · NUL: ${terminatorLabel(value.terminated, t)}`
        : ''
    if (field.key === descriptor.summaryField) return flags ? [flags] : []
    const formatted = valueFor(value, field, t)
    if (formatted.swatch) swatch = { color: formatted.swatch, opacity: 1 }
    const full = formatted.text.replace(/\r?\n/g, ' ↵ ')
    const compact = full.length > 200 ? full.slice(0, 200) + '…' : full
    return [`${short}: ${compact}${flags ? ' · ' + flags : ''}`]
  })
  return { context, summary: values.join(' · '), changedText: textChanged, swatch }
}
export function structuredTransfersTranslation(
  profile: StructuredProfileId,
  groups: StructuredSetName[],
): boolean {
  return editableFields(profile).some(
    (f) =>
      groups.includes(groupFor(f)) &&
      (f.kind === 'ascf' || f.kind === 'unicode' || f.kind === 'unicodeList'),
  )
}
