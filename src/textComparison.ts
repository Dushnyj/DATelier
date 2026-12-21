import { compareRecords, mergeRecords, type RecordDifference } from './recordComparison.ts'
import type { TextRow } from './textTable.ts'
import type { Translate } from './model.ts'
import type { ComparisonValue } from './comparePresentation.ts'

export type TextSetName = 'text'
export const textComparisonGroups: TextSetName[] = ['text']
export type TextDifference = RecordDifference<TextRow, TextSetName>

// ASCF is atomic: copying the encoding without its text might make a Unicode
// value invalid in Latin-1; the terminator belongs to the same serialized field.
const fields = ['text', 'mode', 'terminated'] as const satisfies readonly (keyof TextRow)[]
export function diffText(base: TextRow[], other: TextRow[], groups: TextSetName[] = textComparisonGroups) {
  return compareRecords(base, other, groups, () => fields)
}
export function mergeText(base: TextRow[], differences: TextDifference[]) {
  return mergeRecords(base, differences, () => fields)
}

export function textComparisonLabels(t: Translate): Record<TextSetName, string> {
  return { text: t('Строка (ASCF)', 'String (ASCF)') }
}

const shortLabel = (key: (typeof fields)[number], t: Translate) =>
  key === 'text'
    ? t('Текст', 'Text')
    : key === 'mode'
      ? t('Кодировка', 'Encoding')
      : t('Терминатор', 'Terminator')

export const modeLabel = (mode: TextRow['mode']) => (mode === 'a' ? 'a · Latin-1' : 'u · UTF-16LE')
export const terminatorLabel = (terminated: boolean, t: Translate) =>
  terminated ? t('Есть (NUL)', 'Present (NUL)') : t('Нет', 'Absent')

function visibleWhitespace(value: string) {
  return value.replace(/ /g, '·').replace(/\t/g, '⇥').replace(/\r/g, '␍').replace(/\n/g, '↵\n')
}
function textValue(value: string, t: Translate, showWhitespace: boolean): ComparisonValue {
  if (!value) return { text: t('Пусто', 'Empty'), state: 'empty' }
  if (showWhitespace || !value.trim())
    return {
      text: visibleWhitespace(value),
      detail: t('Пробелы ·, табуляция ⇥, новая строка ↵', 'Spaces ·, tab ⇥, new line ↵'),
    }
  return { text: value }
}

export function presentTextDifferences(
  item: TextDifference,
  t: Translate,
  field: 'name' | 'string' | 'text',
) {
  const missing = !item.base || !item.other
  const a = item.base?.text,
    b = item.other?.text
  const showWhitespace =
    a !== undefined && b !== undefined && a !== b && a.replace(/\s/g, '') === b.replace(/\s/g, '')
  const valueFor = (key: (typeof fields)[number], row?: TextRow): ComparisonValue => {
    if (!row) return { text: t('Запись отсутствует', 'Record absent'), state: 'missing' }
    if (key === 'text') return textValue(row.text, t, showWhitespace)
    if (key === 'mode') return { text: modeLabel(row.mode) }
    return { text: terminatorLabel(row.terminated, t) }
  }
  return fields
    .filter((key) => missing || item.base?.[key] !== item.other?.[key])
    .map((key) => ({
      key,
      group: 'text' as const,
      label: key === 'text' ? `${shortLabel(key, t)} (${field})` : shortLabel(key, t),
      shortLabel: shortLabel(key, t),
      base: valueFor(key, item.base),
      other: valueFor(key, item.other),
    }))
}

export function textDifferenceLabel(item: TextDifference, t: Translate) {
  return fields
    .filter((key) => item.base?.[key] !== item.other?.[key])
    .map((key) => shortLabel(key, t))
    .join(' · ')
}

export function textSideSummary(item: TextDifference, side: 'base' | 'other', t: Translate) {
  if (!item[side]) return t('Запись отсутствует', 'Record absent')
  if (!item.base) return t('Новая запись целиком', 'Entire new record')
  if (!item.other) return t('Только в рабочем файле', 'Working file only')
  return presentTextDifferences(item, t, 'string')
    .filter((field) => field.key !== 'text')
    .map((field) => `${field.shortLabel}: ${field[side].text}`)
    .join(' · ')
}
