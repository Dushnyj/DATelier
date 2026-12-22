import type { AscfValue } from './binary.ts'
import { field, type StructuredDescriptor, type StructuredField } from './structuredSchema.ts'
import { neutralComplexProfiles } from './neutralComplexProfiles.ts'
import { neutralSkillProfiles } from './neutralSkillProfiles.ts'
import { neutralMiscProfiles } from './neutralMiscProfiles.ts'
import { lineageWorldProfiles } from './lineageWorldProfiles.ts'
import { lineageEquipmentProfiles } from './lineageEquipmentProfiles.ts'
export * from './structuredSchema.ts'
const id = field('id', ['ID', 'ID'], 'uint')
const description = field('description', ['Описание', 'Description'], 'ascf', 'description')
const coordinates = [
  field('loc_x', ['Координата X', 'Coordinate X'], 'float', 'coordinates'),
  field('loc_y', ['Координата Y', 'Coordinate Y'], 'float', 'coordinates'),
  field('loc_z', ['Координата Z', 'Coordinate Z'], 'float', 'coordinates'),
]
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
  huntingzone: {
    id: 'huntingzone',
    label: ['Зоны охоты', 'Hunting zones'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'level'],
    summaryField: 'name',
    fields: [
      id,
      field('hunting_type', ['Тип зоны (UINT)', 'Zone type (UINT)'], 'uint'),
      field('level', ['Уровень', 'Level'], 'uint'),
      field('unk_1', ['UNK_1 (UINT)', 'UNK_1 (UINT)'], 'uint', 'advanced'),
      ...coordinates,
      field('extra', ['Доп. строка (extra)', 'Extra string'], 'ascf', 'advanced'),
      field('affiliated_area_id', ['ID области', 'Area ID'], 'uint'),
      field('name', ['Название зоны', 'Zone name'], 'ascf'),
    ],
  },
  raiddata: {
    id: 'raiddata',
    label: ['Рейдовые боссы', 'Raid bosses'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'npc_id', 'npc_level'],
    summaryField: 'raid_desc',
    fields: [
      id,
      field('npc_id', ['ID NPC', 'NPC ID'], 'uint'),
      field('npc_level', ['Ур. NPC', 'NPC lvl'], 'uint'),
      field('affiliated_area_id', ['ID области', 'Area ID'], 'uint'),
      ...coordinates,
      field('raid_desc', ['Описание босса', 'Boss description'], 'ascf', 'description', {
        multiline: true,
      }),
    ],
  },
  actionname: {
    id: 'actionname',
    label: ['Действия персонажа', 'Character actions'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'cmd',
    secondaryField: 'name',
    fields: [
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
      id,
      field('type', ['Type (INT)', 'Type (INT)'], 'int', 'advanced', { defaultValue: -1 }),
      field('category', ['Категория (UINT)', 'Category (UINT)'], 'uint', 'categories'),
      // cat2_cnt is a packed CNTR derived from the exact list length.
      // Its values are signed INT, including negative values in the originals.
      field('c', ['Доп. категории (c)', 'Additional categories (c)'], 'intList', 'categories'),
      field('cmd', ['Название действия (cmd)', 'Action title (cmd)'], 'ascf'),
      field('icon', ['Ресурс иконки', 'Icon resource'], 'ascf'),
      field('name', ['Описание действия (name)', 'Action description (name)'], 'ascf', 'description', {
        multiline: true,
      }),
      field('desc', ['Команда (desc)', 'Command token (desc)'], 'unicode'),
    ],
  },
  commandname: {
    id: 'commandname',
    label: ['Игровые команды', 'Game commands'],
    crcProfile: 'Lineage2Ver413',
    // Aliases such as a and attack share both numeric fields. The exact alias
    // text, not the ASCF flags or either numeric value, identifies a row.
    keyFields: ['name'],
    listKeyFields: ['id', 'nbr'],
    editableKeyFields: ['name'],
    createFields: ['id', 'nbr'],
    summaryField: 'name',
    fields: [
      field('nbr', ['Номер (nbr)', 'Number (nbr)'], 'uint', 'basic', { columnLabel: ['Номер', 'No.'] }),
      id,
      field('name', ['Имя команды', 'Command alias'], 'ascf'),
    ],
  },
  optiondata_client: {
    id: 'optiondata_client',
    label: ['Описание бонусов', 'Option descriptions'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'level', 'var_of_level'],
    summaryField: 'effect1_desc',
    secondaryField: 'effect2_desc',
    fields: [
      id,
      field('level', ['Level (UINT)', 'Level (UINT)'], 'uint', 'basic', {
        columnLabel: ['Level', 'Level'],
      }),
      field('var_of_level', ['Var of level (UINT)', 'Var of level (UINT)'], 'uint', 'basic', {
        columnLabel: ['Var', 'Var'],
      }),
      field('effect1_desc', ['Описание эффекта 1', 'Effect description 1'], 'ascf', 'description', {
        multiline: true,
      }),
      field('effect2_desc', ['Описание эффекта 2', 'Effect description 2'], 'ascf', 'description', {
        multiline: true,
      }),
      field('effect3_desc', ['Описание эффекта 3', 'Effect description 3'], 'ascf', 'description', {
        multiline: true,
      }),
    ],
  },
  variationeffectgrp: {
    id: 'variationeffectgrp',
    label: ['Эффекты аугментации', 'Augmentation effects'],
    crcProfile: 'Lineage2Ver413',
    // The DDF does not define the semantics of these five parameters. Keep
    // their full tuple as the identity; do not merge distinct effects.
    keyFields: ['int1', 'int2', 'int3', 'int4', 'int5'],
    summaryField: 'effect',
    secondaryField: 'attribute',
    fields: [
      field('int1', ['int1 (UINT)', 'int1 (UINT)'], 'uint', 'basic', { columnLabel: ['int1', 'int1'] }),
      field('int2', ['int2 (UINT)', 'int2 (UINT)'], 'uint', 'basic', { columnLabel: ['int2', 'int2'] }),
      field('int3', ['int3 (UINT)', 'int3 (UINT)'], 'uint', 'basic', { columnLabel: ['int3', 'int3'] }),
      field('int4', ['int4 (UINT)', 'int4 (UINT)'], 'uint', 'basic', { columnLabel: ['int4', 'int4'] }),
      field('int5', ['int5 (UINT)', 'int5 (UINT)'], 'uint', 'basic', { columnLabel: ['int5', 'int5'] }),
      field('effect', ['Ресурс эффекта', 'Effect resource'], 'unicode'),
      field('attribute', ['Атрибут', 'Attribute'], 'ascf'),
    ],
  },
  creditgrp: {
    id: 'creditgrp',
    label: ['Титры', 'Credits'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'html',
    secondaryField: 'image',
    fields: [
      id,
      field('html', ['HTML-ресурс', 'HTML resource'], 'ascf'),
      field('image', ['Ресурс изображения', 'Image resource'], 'ascf'),
      field('time', ['Время (time)', 'Time (time)'], 'uint'),
      field('align', ['Выравнивание (код)', 'Alignment (code)'], 'uint'),
    ],
  },
  eula: {
    id: 'eula',
    label: ['Пользовательское соглашение', 'User agreement'],
    crcProfile: 'GamekitData413',
    singleRecord: true,
    keyFields: [],
    summaryField: 'eula',
    fields: [
      field('eula', ['Текст соглашения', 'Agreement text'], 'ascf', 'description', {
        multiline: true,
        defaultValue: { text: '', mode: 'u', terminated: true },
      }),
      field('fin1', ['fin1 (ASCF)', 'fin1 (ASCF)'], 'ascf', 'advanced', {
        defaultValue: { text: '\r\n', mode: 'a', terminated: true },
      }),
      field('fin2', ['fin2 (ASCF)', 'fin2 (ASCF)'], 'ascf', 'advanced', {
        defaultValue: { text: '\r\n', mode: 'a', terminated: true },
      }),
      field('fin3', ['fin3 (ASCF)', 'fin3 (ASCF)'], 'ascf', 'advanced', {
        defaultValue: { text: 'SafePackage', mode: 'a', terminated: true },
      }),
    ],
  },
  ...neutralComplexProfiles,
  ...neutralSkillProfiles,
  ...neutralMiscProfiles,
  ...lineageWorldProfiles,
  ...lineageEquipmentProfiles,
} as const satisfies Record<string, StructuredDescriptor>

export type StructuredProfileId = keyof typeof structuredProfiles
export type StructuredProfile = Omit<StructuredDescriptor, 'id'> & {
  id: StructuredProfileId
  wireFields: readonly StructuredField[]
}
const profiles = new Map<StructuredProfileId, StructuredProfile>(
  Object.entries(structuredProfiles).map(([id, descriptor]) => {
    const schema: StructuredDescriptor = descriptor
    return [
      id as StructuredProfileId,
      {
        ...schema,
        id: id as StructuredProfileId,
        wireFields: schema.fields,
        fields: schema.fields.filter((f) => !f.countOf),
      },
    ]
  }),
)
export const getStructuredProfile = (id: StructuredProfileId): StructuredProfile => profiles.get(id)!
export function isStructuredProfile(id: unknown): id is StructuredProfileId {
  return typeof id === 'string' && Object.hasOwn(structuredProfiles, id)
}

export function hasFixedStructuredRows(id: StructuredProfileId) {
  const schema = getStructuredProfile(id)
  return !!schema.singleRecord || schema.recordCount !== undefined || schema.fixedRows !== undefined
}
