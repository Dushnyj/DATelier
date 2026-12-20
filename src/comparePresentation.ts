import {
  allSets,
  color,
  isFlame,
  isSerializedField,
  type Difference,
  type Layout,
  type Row,
  type SetName,
  type Translate,
} from './model.ts'
import { speedOptions } from './parameterOptions.ts'
import { soundCatalog, soundPreviewPath } from './soundCatalog.ts'
import { positionLabel, positionPlacement } from './screenSettings.ts'

export function comparisonLabels(t: Translate): Record<SetName, string> {
  return {
    chat: t('Чат', 'Chat'),
    screen: t('Экран', 'Screen'),
    paint: t('Цвет', 'Color'),
    sound: t('Звук', 'Sound'),
    meta: t('Параметры', 'Parameters'),
  }
}

export function comparisonPosition(position: number, t: Translate) {
  return `${position} · ${positionLabel(position, t)}`
}

export const comparisonPositionPlacement = positionPlacement

type FieldKind =
  | 'text'
  | 'subtext'
  | 'number'
  | 'mode'
  | 'position'
  | 'duration'
  | 'speed'
  | 'head'
  | 'color'
  | 'opacity'
  | 'sound'
type Bilingual = readonly [string, string]
type FieldDefinition = {
  key: string
  keys: readonly (keyof Row)[]
  group: SetName
  label: Bilingual
  shortLabel?: Bilingual
  kind: FieldKind
}

function field(
  group: SetName,
  key: keyof Row,
  label: Bilingual,
  kind: FieldKind = 'text',
  shortLabel?: Bilingual,
): FieldDefinition {
  return { group, key, keys: [key], label, shortLabel, kind }
}

// Every encoded SystemMsg field has a presentation. Color channels are intentionally
// represented as one RGB field; unknown fields keep their actual codes/values.
const definitions: readonly FieldDefinition[] = [
  field('chat', 'message', ['Сообщение в чате', 'Chat message']),
  field('chat', 'messageMode', ['Кодировка текста в чате', 'Chat text encoding'], 'mode', [
    'Код. чата',
    'Chat enc.',
  ]),
  field('screen', 'subMessage', ['Сообщение на экране', 'Screen message'], 'subtext', ['Экран', 'Screen']),
  field('screen', 'position', ['Положение на экране', 'Screen position'], 'position', [
    'Позиция',
    'Position',
  ]),
  field('screen', 'duration', ['Длительность', 'Duration'], 'duration'),
  field('screen', 'speed', ['Скорость', 'Speed'], 'speed'),
  field('screen', 'head', ['Маркер над сообщением', 'Message ornament'], 'head', ['Маркер', 'Ornament']),
  field('screen', 'subMessageMode', ['Кодировка текста на экране', 'Screen text encoding'], 'mode', [
    'Код. экрана',
    'Screen enc.',
  ]),
  field('screen', 'screenParam', ['Screen param', 'Screen param']),
  field('screen', 'screenParamMode', ['Кодировка Screen param', 'Screen param encoding'], 'mode'),
  field('screen', 'gfxSubMessage', ['GFX sub message', 'GFX sub message']),
  field('screen', 'gfxSubMessageMode', ['Кодировка GFX sub message', 'GFX sub message encoding'], 'mode'),
  field('screen', 'gfxScreenParam', ['GFX screen param', 'GFX screen param']),
  field(
    'screen',
    'gfxScreenParamMode',
    ['Кодировка GFX screen param', 'GFX screen param encoding'],
    'mode',
  ),
  {
    key: 'color',
    keys: ['colorR', 'colorG', 'colorB'],
    group: 'paint',
    label: ['Цвет', 'Color'],
    kind: 'color',
  },
  field('paint', 'opacity', ['Непрозрачность', 'Opacity'], 'opacity', ['Альфа', 'Opacity']),
  field('sound', 'itemSound', ['Звук сообщения', 'Message sound'], 'sound', ['Звук', 'Sound']),
  field('sound', 'itemSoundMode', ['Кодировка звука', 'Sound encoding'], 'mode', [
    'Код. звука',
    'Sound enc.',
  ]),
  field('meta', 'group', ['Группа (Group)', 'Group'], 'number', ['Группа', 'Group']),
  field('meta', 'type', ['Тип (Type)', 'Type'], 'text', ['Тип', 'Type']),
  field('meta', 'sysMsgRef', ['Sys Msg Ref', 'Sys Msg Ref']),
  field('meta', 'unk0', ['UNK_0', 'UNK_0'], 'number'),
  field('meta', 'unk11', ['UNK_1[1]', 'UNK_1[1]'], 'number'),
  field('meta', 'unk2', ['UNK_2', 'UNK_2'], 'number'),
  field('meta', 'sysMsgRefMode', ['Кодировка Sys Msg Ref', 'Sys Msg Ref encoding'], 'mode'),
  field('meta', 'typeMode', ['Кодировка типа сообщения', 'Message type encoding'], 'mode', [
    'Код. типа',
    'Type enc.',
  ]),
]

// Internal path is obtained through the existing case/alias-aware catalog lookup.
const soundByPreview = new Map(soundCatalog.map((entry) => [entry.preview, entry]))

export interface ComparisonValue {
  text: string
  detail?: string
  state?: 'empty' | 'missing'
  swatch?: string
}

export interface ComparisonField {
  key: string
  group: SetName
  label: string
  shortLabel: string
  base: ComparisonValue
  other: ComparisonValue
}

function textValue(raw: string, t: Translate): ComparisonValue {
  if (!raw) return { text: t('Пусто', 'Empty'), state: 'empty' }
  if (!raw.trim())
    return { text: visibleWhitespace(raw), detail: t('Только пробельные символы', 'Whitespace only') }
  return { text: raw }
}

function visibleWhitespace(raw: string) {
  return raw.replace(/ /g, '·').replace(/\t/g, '⇥').replace(/\r/g, '␍').replace(/\n/g, '↵\n')
}

function valueFor(
  def: FieldDefinition,
  row: Row | undefined,
  t: Translate,
  layout: Layout,
): ComparisonValue {
  if (!row) return { text: t('Запись отсутствует', 'Record absent'), state: 'missing' }
  const raw = row[def.keys[0]]
  const n = Number(raw)
  if (isFlame(layout) && (def.key === 'itemSound' || def.key === 'sysMsgRef')) {
    return { text: String(raw) || '0', detail: raw ? undefined : t('ID не задан', 'ID not set') }
  }
  switch (def.kind) {
    case 'color': {
      const hex = color(row)
      return { text: hex, swatch: hex }
    }
    case 'opacity':
      return { text: `${Math.round((row.opacity * 100) / 255)}% · ${row.opacity}/255` }
    case 'position':
      return { text: comparisonPosition(n, t) }
    case 'duration':
      return { text: `${n} ${t('сек', 'sec')}` }
    case 'speed': {
      const presetLabel = speedOptions(t, n).find(([value]) => value === n)?.[1]
      return { text: `${n} · ${[0, 1, 11].includes(n) ? presetLabel : t('Неизвестно', 'Unknown')}` }
    }
    case 'head':
      return {
        text: `${n} · ${n === 0 ? t('Выключен', 'Off') : n === 1 ? t('Включён', 'On') : t('Неизвестно', 'Unknown')}`,
      }
    case 'mode':
      return {
        text: raw === 'a' ? 'a · Latin-1' : raw === 'u' ? 'u · UTF-16LE' : String(raw),
      }
    case 'subtext':
      return raw === ''
        ? {
            text: t('Пусто', 'Empty'),
            detail: t('При показе используется текст чата', 'Uses the chat message when shown'),
            state: 'empty',
          }
        : textValue(String(raw), t)
    case 'sound': {
      const id = String(raw)
      if (!id) return { text: t('Без звука (пусто)', 'No sound (empty)'), state: 'empty' }
      const preview = soundPreviewPath(id)
      const entry = preview ? soundByPreview.get(preview) : undefined
      return entry && entry.label !== id ? { text: entry.label, detail: id } : { text: id }
    }
    case 'number':
      return { text: String(raw) }
    default:
      return textValue(String(raw), t)
  }
}

export function presentDifferences(
  item: Difference,
  t: Translate,
  layout: Layout = 'Interlude',
): ComparisonField[] {
  // New records are transferred in full and working-only records are not deleted.
  // Show their contents explicitly rather than hiding them by a group filter.
  const missingRecord = !item.base || !item.other
  const groups = missingRecord ? allSets : item.changes
  return definitions
    .filter(
      (def) =>
        groups.includes(def.group) &&
        def.keys.every((key) => isSerializedField(key, layout)) &&
        (missingRecord || def.keys.some((key) => item.base?.[key] !== item.other?.[key])),
    )
    .map((def) => {
      let base = valueFor(def, item.base, t, layout)
      let other = valueFor(def, item.other, t, layout)
      // Visually equal text can differ only in whitespace; make those differences legible.
      const a = item.base?.[def.keys[0]],
        b = item.other?.[def.keys[0]]
      if (
        typeof a === 'string' &&
        typeof b === 'string' &&
        a &&
        b &&
        a !== b &&
        a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim() &&
        a.replace(/\s/g, '') === b.replace(/\s/g, '')
      ) {
        const detail = t('Пробелы ·, табуляция ⇥, новая строка ↵', 'Spaces ·, tab ⇥, new line ↵')
        base = { text: visibleWhitespace(a), detail }
        other = { text: visibleWhitespace(b), detail }
      }
      const numericLabel = isFlame(layout)
        ? def.key === 'itemSound'
          ? t('ID звука', 'Sound ID')
          : def.key === 'sysMsgRef'
            ? t('ID голоса', 'Voice ID')
            : undefined
        : undefined
      return {
        key: def.key,
        group: def.group,
        label: numericLabel ?? t(...def.label),
        shortLabel: numericLabel ?? t(...(def.shortLabel ?? def.label)),
        base,
        other,
      }
    })
}

export function sideDifferenceSummary(
  item: Difference,
  side: 'base' | 'other',
  t: Translate,
  layout: Layout = 'Interlude',
): string {
  if (!item[side]) return t('Запись отсутствует', 'Record absent')
  if (!item.base) return t('Новая запись целиком', 'Entire new record')
  if (!item.other) return t('Только в рабочем файле', 'Working file only')
  return presentDifferences(item, t, layout)
    .filter((f) => f.key !== 'message')
    .sort((a, b) => summaryPriority(a.key) - summaryPriority(b.key))
    .map((f) => {
      const value = f[side]
      const detail = f.key === 'itemSound' && value.detail ? ` (${value.detail})` : ''
      return `${f.shortLabel}: ${value.text}${detail}`
    })
    .join(' · ')
}

// Compact changed settings need to remain visible even if a screen string is very long.
const priorityKeys = [
  'speed',
  'color',
  'opacity',
  'position',
  'duration',
  'head',
  'group',
  'type',
  'unk0',
  'unk11',
  'unk2',
  'messageMode',
  'subMessageMode',
  'itemSoundMode',
  'sysMsgRefMode',
  'typeMode',
  'itemSound',
  'subMessage',
  'screenParam',
  'gfxSubMessage',
  'gfxScreenParam',
  'sysMsgRef',
] as const
function summaryPriority(key: string) {
  const index = priorityKeys.findIndex((entry) => entry === key)
  return index < 0 ? priorityKeys.length : index
}
