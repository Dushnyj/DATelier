import type { GamekitCrcProfile } from './gamekit413.ts'
import type { AscfValue } from './binary.ts'

// A decimal JS number alone cannot preserve NaN payloads or -0 through JSON.
export type Float32Value = { bits: number }
export type StructuredValue = number | string | AscfValue | Float32Value | StructuredValue[] | null
type Label = readonly [string, string]
export type StructuredGroup =
  | 'basic'
  | 'description'
  | 'coordinates'
  | 'categories'
  | 'set'
  | 'enchant'
  | 'resources'
  | 'sounds'
  | 'materials'
  | 'cast'
  | 'shot'
  | 'impact'
  | 'voice'
  | 'geometry'
  | 'appearance'
  | 'objectives'
  | 'requirements'
  | 'humanModels'
  | 'elfModels'
  | 'dwarfModels'
  | 'orcModels'
  | 'kamaelModels'
  | 'npcModels'
  | 'advanced'
export const structuredGroupLabels: Record<StructuredGroup, Label> = {
  basic: ['Основное', 'General'],
  description: ['Описание', 'Description'],
  coordinates: ['Координаты', 'Coordinates'],
  categories: ['Категории', 'Categories'],
  set: ['Комплект', 'Set'],
  enchant: ['Заточка', 'Enchant bonus'],
  resources: ['Ресурсы', 'Resources'],
  sounds: ['Звуки', 'Sounds'],
  materials: ['Материалы', 'Materials'],
  cast: ['Применение', 'Cast'],
  shot: ['Полёт', 'Shot'],
  impact: ['Попадание', 'Impact'],
  voice: ['Голоса', 'Voice'],
  geometry: ['Геометрия', 'Geometry'],
  appearance: ['Внешний вид', 'Appearance'],
  objectives: ['Задачи', 'Objectives'],
  requirements: ['Условия', 'Requirements'],
  humanModels: ['Люди', 'Humans'],
  elfModels: ['Эльфы', 'Elves'],
  dwarfModels: ['Гномы', 'Dwarves'],
  orcModels: ['Орки', 'Orcs'],
  kamaelModels: ['Камаэль', 'Kamael'],
  npcModels: ['NPC', 'NPC'],
  advanced: ['Параметры', 'Parameters'],
}
export type StructuredFieldKind =
  | 'uint'
  | 'int'
  | 'byte'
  | 'ascf'
  | 'unicode'
  | 'bytes'
  | 'unicodeList'
  | 'rgb'
  | 'float'
  | 'intList'
  | 'uintList'
  | 'byteList'
  | 'floatList'
  | 'tupleList'

export type StructuredField = {
  key: string
  label: Label
  /** Optional compact label for the table column, not the editor field. */
  columnLabel?: Label
  kind: StructuredFieldKind
  section: 'main' | 'advanced'
  group: StructuredGroup
  groupLabel: Label
  /** Length of a fixed byte array, including RGB. */
  length?: number
  /** Physical count encoding; fixed length omits the count. */
  count?: 'u32' | 'packed' | 'byte' | { from: string }
  /** A physical count slot preceding one or more list fields. Derived from the referenced list. */
  countOf?: string
  /** Tuple members are serialized in order. Each row is an array of values. */
  items?: readonly StructuredField[]
  /** Column layout stores all members of one kind first, while exposing paired rows in the editor. */
  tupleLayout?: 'columns'
  /** Optional physical field; null means that its bytes are absent. */
  when?: { key: string; equals: number } | { key: string; length: number }
  /** Editor-only identity, not written to DAT. */
  virtual?: boolean
  /** Physical occurrence of identical base keys (one-based). */
  ordinalOf?: readonly string[]
  /** Override presentation of an editable text field. */
  multiline?: boolean
  /** Suggest a free ordinal when creating/cloning a row, not when reading or writing it. */
  incrementOnCreate?: boolean
  /** Template for a freshly created row. Never serialized as metadata. */
  defaultValue?: StructuredValue
}

export function field(
  key: string,
  label: Label,
  kind: StructuredFieldKind,
  group: StructuredGroup = 'basic',
  options: Pick<
    StructuredField,
    | 'length'
    | 'defaultValue'
    | 'multiline'
    | 'incrementOnCreate'
    | 'columnLabel'
    | 'count'
    | 'countOf'
    | 'items'
    | 'tupleLayout'
    | 'when'
    | 'virtual'
    | 'ordinalOf'
  > = {},
): StructuredField {
  return {
    key,
    label,
    kind,
    group,
    groupLabel: structuredGroupLabels[group],
    section: group === 'advanced' ? 'advanced' : 'main',
    ...options,
  }
}

export type StructuredDescriptor = {
  id: string
  /** Unlocalized original basename; omit for EN/RU profiles. */
  filename?: string
  /** Physical fixed record count with no leading count word. */
  recordCount?: number
  /** Counted table with enforced record count, where required. */
  fixedRows?: number
  label: Label
  crcProfile: GamekitCrcProfile
  /** Default physical container for newly created documents; distinct from Gamekit CRC profile. */
  defaultContainer?: 'GamekitData413' | 'Lineage2Ver413'
  keyFields: readonly string[]
  /** One implicit record without a count or physical key (e.g. EULA). */
  singleRecord?: boolean
  /** Numeric identifiers shown in the list independently of the stable row key. */
  listKeyFields?: readonly string[]
  /** Identity fields that support an explicit rekey when edited. */
  editableKeyFields?: readonly string[]
  /** Non-key values requested alongside the key in the create/duplicate dialog. */
  createFields?: readonly string[]
  fields: readonly StructuredField[]
  summaryField: string
  secondaryField?: string
}
