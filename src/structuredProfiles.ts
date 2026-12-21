import type { GamekitCrcProfile } from './gamekit413.ts'
import type { AscfValue } from './binary.ts'

export type StructuredValue = number | string | AscfValue | number[] | string[]
type Label = readonly [string, string]
export type StructuredGroup = 'basic' | 'description' | 'set' | 'enchant' | 'advanced'
export const structuredGroupLabels: Record<StructuredGroup, Label> = {
  basic: ['Основное', 'General'],
  description: ['Описание', 'Description'],
  set: ['Комплект', 'Set'],
  enchant: ['Заточка', 'Enchant bonus'],
  advanced: ['Параметры', 'Parameters'],
}
export type StructuredFieldKind =
  'uint' | 'int' | 'byte' | 'ascf' | 'unicode' | 'bytes' | 'unicodeList' | 'rgb'

export type StructuredField = {
  key: string
  label: Label
  kind: StructuredFieldKind
  section: 'main' | 'advanced'
  group: StructuredGroup
  groupLabel: Label
  /** Length of a fixed byte array, including RGB. */
  length?: number
  /** Override presentation of an editable text field. */
  multiline?: boolean
  /** Suggest a free ordinal when creating/cloning a row, not when reading or writing it. */
  incrementOnCreate?: boolean
  /** Template for a freshly created row. Never serialized as metadata. */
  defaultValue?: StructuredValue
}

function field(
  key: string,
  label: Label,
  kind: StructuredFieldKind,
  group: StructuredGroup = 'basic',
  options: Pick<StructuredField, 'length' | 'defaultValue' | 'multiline' | 'incrementOnCreate'> = {},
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

type StructuredDescriptor = {
  id: string
  label: Label
  crcProfile: GamekitCrcProfile
  keyFields: readonly string[]
  fields: readonly StructuredField[]
  summaryField: string
  secondaryField?: string
}

const id = field('id', ['ID', 'ID'], 'uint')
const description = field('description', ['Описание', 'Description'], 'ascf', 'description')
const none: AscfValue = { text: 'none', mode: 'a', terminated: true }

// Physical storage order matches the High Five (Scryde) DDFs.
// In particular, item set counts are serialized by unicodeList and are NOT the
// preceding, semantically independent supercnt0/supercnt1 uint parameters.
export const structuredProfiles = {
  npcname: {
    id: 'npcname',
    label: ['Имена NPC', 'NPC names'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    summaryField: 'name',
    secondaryField: 'description',
    fields: [
      id,
      field('name', ['Имя NPC', 'NPC name'], 'ascf'),
      field('description', ['Титул NPC', 'NPC title'], 'ascf', 'description'),
      field('rgb', ['Цвет NPC (RGB)', 'NPC color (RGB)'], 'rgb', 'basic', {
        length: 3,
        defaultValue: [156, 232, 169],
      }),
      field('reserved1', ['Reserved1 (байт)', 'Reserved1 (byte)'], 'byte', 'advanced', {
        defaultValue: 255,
      }),
    ],
  },
  skillname: {
    id: 'skillname',
    label: ['Имена и описания умений', 'Skill names and descriptions'],
    crcProfile: 'GamekitData413',
    keyFields: ['id', 'level'],
    summaryField: 'name',
    secondaryField: 'description',
    fields: [
      id,
      field('level', ['Уровень', 'Level'], 'uint'),
      field('name', ['Название умения', 'Skill name'], 'ascf'),
      description,
      field('desc_add1', ['Доп. название / заточка', 'Additional name / enchant'], 'ascf', 'description', {
        defaultValue: none,
      }),
      field('desc_add2', ['Доп. описание', 'Additional description'], 'ascf', 'description', {
        defaultValue: none,
      }),
    ],
  },
  itemname: {
    id: 'itemname',
    label: ['Названия предметов', 'Item names'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    summaryField: 'name',
    secondaryField: 'add_name',
    fields: [
      id,
      field('name', ['Название предмета', 'Item name'], 'unicode'),
      field('add_name', ['Доп. название', 'Additional name'], 'unicode'),
      description,
      field('popup', ['Popup (INT)', 'Popup (INT)'], 'int', 'advanced', { defaultValue: -1 }),
      field('supercnt0', ['Supercnt0 (параметр комплекта)', 'Supercnt0 (set parameter)'], 'uint', 'set'),
      field('set_ids', ['Элементы комплекта', 'Set elements'], 'unicodeList', 'set'),
      field('set_bonus_desc', ['Бонус комплекта', 'Set bonus'], 'ascf', 'set'),
      field('supercnt1', ['Supercnt1 (доп. параметр)', 'Supercnt1 (extra set parameter)'], 'uint', 'set'),
      field('set_extra_ids', ['Доп. элементы комплекта', 'Extra set elements'], 'unicodeList', 'set'),
      field('set_extra_desc', ['Доп. бонус комплекта', 'Extra set bonus'], 'ascf', 'set'),
      field('unk1', ['UNK1 (9 байтов)', 'UNK1 (9 bytes)'], 'bytes', 'advanced', { length: 9 }),
      field('special_enchant_amount', ['Требуемая заточка', 'Required enchant level'], 'uint', 'enchant'),
      field('special_enchant_desc', ['Бонус заточки', 'Enchant bonus'], 'ascf', 'enchant'),
      field('unk2', ['UNK2 (UINT)', 'UNK2 (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
    ],
  },
  gametip: {
    id: 'gametip',
    label: ['Игровые подсказки', 'Game tips'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    summaryField: 'tip',
    fields: [
      id,
      field('int1', ['Int1 (UINT)', 'Int1 (UINT)'], 'uint', 'advanced', { defaultValue: 3 }),
      field('int2', ['Int2 (UINT)', 'Int2 (UINT)'], 'uint', 'advanced'),
      field('enable', ['Включено (raw)', 'Enabled (raw)'], 'uint', 'basic', { defaultValue: 1 }),
      field('tip', ['Текст подсказки', 'Tip text'], 'ascf', 'description'),
    ],
  },
  castlename: {
    id: 'castlename',
    label: ['Замки и владения', 'Castles and holdings'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'castle_name',
    secondaryField: 'location',
    fields: [
      field('nbr', ['Порядковый номер (nbr)', 'Record number (nbr)'], 'uint', 'advanced', {
        defaultValue: 0,
        incrementOnCreate: true,
      }),
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
      id,
      field('castle_name', ['Название владения', 'Holding name'], 'ascf'),
      field('location', ['Расположение', 'Location'], 'ascf'),
      field('desc', ['Описание', 'Description'], 'ascf', 'description', { multiline: true }),
      field('extra1', ['Ресурс значка (extra1)', 'Icon resource (extra1)'], 'ascf', 'advanced'),
      field('extra2', ['Доп. ресурс значка (extra2)', 'Extra icon resource (extra2)'], 'ascf', 'advanced'),
      field('extra3', ['Ресурс интерфейса (extra3)', 'UI resource (extra3)'], 'ascf', 'advanced'),
      field('extra4', ['Доп. название (extra4)', 'Additional name (extra4)'], 'ascf', 'advanced'),
    ],
  },
  servername: {
    id: 'servername',
    label: ['Названия серверов', 'Server names'],
    crcProfile: 'GamekitData413',
    keyFields: ['server_id'],
    summaryField: 'server_name',
    fields: [
      field('server_id', ['ID сервера', 'Server ID'], 'uint'),
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
      field('server_name', ['Название сервера', 'Server name'], 'ascf'),
      field(
        'server_desc',
        ['Доп. текст сервера (server_desc)', 'Additional server text (server_desc)'],
        'ascf',
        'description',
        {
          multiline: true,
        },
      ),
    ],
  },
  staticobject: {
    id: 'staticobject',
    label: ['Названия объектов мира', 'World object names'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'name',
    fields: [id, field('name', ['Название объекта', 'Object name'], 'unicode')],
  },
  productname: {
    id: 'productname',
    label: ['Товары магазина', 'Shop products'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'name',
    secondaryField: 'icon',
    fields: [
      id,
      field('name', ['Название товара', 'Product name'], 'unicode'),
      field('str', ['Описание товара', 'Product description'], 'ascf', 'description', { multiline: true }),
      field('icon', ['Ресурс иконки', 'Icon resource'], 'unicode'),
    ],
  },
  hennagrp: {
    id: 'hennagrp',
    label: ['Татуировки и краски', 'Hennas and dyes'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    summaryField: 'name',
    secondaryField: 'symbol_add_name',
    fields: [
      id,
      field('dye_id', ['ID краски', 'Dye ID'], 'uint'),
      field('name', ['Название татуировки', 'Henna name'], 'ascf'),
      field('icon', ['Ресурс иконки', 'Icon resource'], 'ascf'),
      field('symbol_add_name', ['Характеристики (текст)', 'Stat modifiers (text)'], 'ascf', 'description'),
      field('symbol_add_desc', ['Описание эффекта', 'Effect description'], 'ascf', 'description', {
        multiline: false,
      }),
    ],
  },
  symbolname: {
    id: 'symbolname',
    label: ['Символы интерфейса', 'UI symbols'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'filename',
    secondaryField: 'alias',
    fields: [
      id,
      field('filename', ['Имя символа (filename)', 'Symbol name (filename)'], 'ascf'),
      field('alias', ['Ресурс символа (alias)', 'Symbol resource (alias)'], 'ascf'),
      field('UNK_0', ['UNK_0 (UINT)', 'UNK_0 (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
    ],
  },
} as const satisfies Record<string, StructuredDescriptor>

export type StructuredProfileId = keyof typeof structuredProfiles
export type StructuredProfile = Omit<StructuredDescriptor, 'id'> & { id: StructuredProfileId }
export const getStructuredProfile = (id: StructuredProfileId): StructuredProfile => structuredProfiles[id]
export function isStructuredProfile(id: unknown): id is StructuredProfileId {
  return typeof id === 'string' && Object.hasOwn(structuredProfiles, id)
}
