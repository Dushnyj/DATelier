import {
  field,
  type StructuredDescriptor,
  type StructuredField,
  type StructuredGroup,
} from './structuredSchema.ts'

/** Verified standard High Five payloads: armorgrp/weapongrp via the legacy DDFs;
 * npcgrp via the corrected DDF (UNICODE icon instead of the obsolete UINT UNK_3).
 * All resource arrays and unknown physical parameters remain typed and lossless.
 * The reference files used the standard 413 envelope, so new Gamekit files
 * use its canonical checksum; the actual checksum of imported Gamekit wins. */
const u32 = (key: string, ru: string, en: string, group: StructuredGroup = 'basic') =>
  field(key, [ru, en], 'uint', group)
const i32 = (key: string, ru: string, en: string, group: StructuredGroup = 'basic') =>
  field(key, [ru, en], 'int', group)
const rawU32 = (key: string) => u32(key, `${key} (UINT32)`, `${key} (UINT32)`, 'advanced')
const resource = (key: string, ru: string, en: string, group: StructuredGroup = 'resources') =>
  field(key, [ru, en], 'unicode', group)
const resources = (
  key: string,
  ru: string,
  en: string,
  group: StructuredGroup = 'resources',
  length?: number,
) => field(key, [ru, en], 'unicodeList', group, length !== undefined ? { length } : { count: 'u32' })
const rawFloats = (key: string, length: number, group: StructuredGroup) =>
  field(key, [`${key} (${length} FLOAT32)`, `${key} (${length} FLOAT32)`], 'floatList', group, { length })
const id = u32('id', 'ID предмета', 'Item ID')

// Common physical prefix shared by ETC item, armor and weapon records;
// preserve independently counted lists and fixed-size resource slots.
const equipmentPrefix = (
  tag: number,
  unkHex: string,
  unkList: string,
  unkWord: string,
): StructuredField[] => [
  field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: tag }),
  id,
  u32('drop_type', 'Тип падения', 'Drop type'),
  u32('drop_anim_type', 'Тип анимации падения', 'Drop animation type'),
  u32('drop_radius', 'Радиус падения', 'Drop radius'),
  u32('drop_height', 'Высота падения', 'Drop height'),
  rawU32('UNK_0'),
  ...[1, 2, 3].map((n) => resource(`drop_mesh${n}`, `Модель падения ${n}`, `Drop mesh ${n}`)),
  ...[1, 2, 3].map((n) => resource(`drop_tex${n}`, `Текстура падения ${n}`, `Drop texture ${n}`)),
  resource('drop_extratex1', 'Доп. текстура падения', 'Additional drop texture'),
  field('newdata', ['newdata (8 UINT)', 'newdata (8 UINT)'], 'uintList', 'advanced', { length: 8 }),
  resources('icon', 'Иконки (5)', 'Icons (5)', 'resources', 5),
  i32('durability', 'Прочность', 'Durability'),
  u32('weight', 'Вес', 'Weight'),
  u32('material', 'Код материала', 'Material code'),
  u32('crystallizable', 'Кристаллизация (код)', 'Crystallizable (code)'),
  field(unkHex, [`${unkHex} (UINT/HEX)`, `${unkHex} (UINT/HEX)`], 'uint', 'advanced'),
  field(unkList, [`${unkList} (UINT[])`, `${unkList} (UINT[])`], 'uintList', 'advanced', { count: 'u32' }),
  rawU32(unkWord),
  resource('timetab', 'timetab (ресурс)', 'timetab (resource)', 'advanced'),
  u32('body_part', 'Часть тела (код)', 'Body part (code)'),
]

// MTX stores separate counted mesh and texture arrays. MTX3 follows with
// counted [mesh, byte, byte] tuples, another counted texture list and a final
// UNICODE string. Counts are physically separate and never flattened away.
function armorModels(key: string, ru: string, en: string, group: StructuredGroup): StructuredField[] {
  return [
    resources(`${key}_mesh`, `${ru} · модели`, `${en} · meshes`, group),
    resources(`${key}_texture`, `${ru} · текстуры`, `${en} · textures`, group),
    field(
      `${key}_add_mesh`,
      [`${ru} · дополнительные модели`, `${en} · additional meshes`],
      'tupleList',
      group,
      {
        count: 'u32',
        items: [
          resource('mesh', 'Модель', 'Mesh', group),
          field('byte_1', ['Байт 1', 'Byte 1'], 'byte', group),
          field('byte_2', ['Байт 2', 'Byte 2'], 'byte', group),
        ],
      },
    ),
    resources(`${key}_add_texture`, `${ru} · доп. текстуры`, `${en} · additional textures`, group),
    resource(
      `${key}_add_textext`,
      `${ru} · доп. ресурс textext`,
      `${en} · additional textext resource`,
      group,
    ),
  ]
}
const bodyPair = (key: string, ru: string, en: string, group: StructuredGroup) => [
  ...armorModels(`m_${key}`, `${ru} (муж.)`, `${en} (male)`, group),
  ...armorModels(`f_${key}`, `${ru} (жен.)`, `${en} (female)`, group),
]

const secondWeapon = { key: 'wpn_mesh', length: 2 } as const
const raidEffect = { key: 'rb_effect_on', equals: 1 } as const
const wpnGroup = 'geometry' as const

export const lineageEquipmentProfiles = {
  armorgrp: {
    id: 'armorgrp',
    filename: 'armorgrp.dat',
    label: ['Модели и параметры брони', 'Armor models and parameters'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'tag'],
    summaryField: 'icon',
    secondaryField: 'drop_mesh1',
    fields: [
      ...equipmentPrefix(1, 'UNK_3', 'UNK_4_tab', 'UNK_5'),
      ...bodyPair('HumnFigh', 'Человек-воин', 'Human fighter', 'humanModels'),
      ...bodyPair('DarkElf', 'Тёмный эльф', 'Dark elf', 'elfModels'),
      ...bodyPair('Dorf', 'Гном', 'Dwarf', 'dwarfModels'),
      ...bodyPair('Elf', 'Эльф', 'Elf', 'elfModels'),
      ...bodyPair('HumnMyst', 'Человек-маг', 'Human mystic', 'humanModels'),
      ...bodyPair('OrcFigh', 'Орк-воин', 'Orc fighter', 'orcModels'),
      ...bodyPair('OrcMage', 'Орк-маг', 'Orc mystic', 'orcModels'),
      ...bodyPair('Kamael', 'Камаэль', 'Kamael', 'kamaelModels'),
      ...armorModels('NPC', 'NPC', 'NPC', 'npcModels'),
      resource('att_eff', 'Эффект атаки', 'Attack effect'),
      resources('item_sound', 'Звуки предмета', 'Item sounds', 'sounds'),
      resource('drop_sound', 'Звук падения', 'Drop sound', 'sounds'),
      resource('equip_sound', 'Звук экипировки', 'Equip sound', 'sounds'),
      rawU32('UNK_6'),
      rawU32('UNK_7'),
      u32('armor_type', 'Тип брони (код)', 'Armor type (code)'),
      u32('crystal_type', 'Тип кристалла (код)', 'Crystal type (code)'),
      u32('avoid_mod', 'Модификатор уклонения (UINT)', 'Evasion modifier (UINT)'),
      u32('pdef', 'Физическая защита', 'Physical defense'),
      u32('mdef', 'Магическая защита', 'Magical defense'),
      u32('mpbonus', 'Бонус MP', 'MP bonus'),
      rawU32('UNK_8'),
    ],
  },
  weapongrp: {
    id: 'weapongrp',
    filename: 'weapongrp.dat',
    label: ['Модели и параметры оружия', 'Weapon models and parameters'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'tag'],
    summaryField: 'icon',
    secondaryField: 'drop_mesh1',
    fields: [
      ...equipmentPrefix(0, 'UNK_1', 'UNK_2_tab', 'UNK_3'),
      u32('handness', 'Способ удержания (код)', 'Handness (code)'),
      // A single count covers the mesh strings AND the corresponding independent
      // UINT words. The byte stream is column-major: all strings, all words.
      field(
        'wpn_mesh',
        ['Модели оружия и параметры', 'Weapon meshes and parameters'],
        'tupleList',
        wpnGroup,
        {
          count: 'u32',
          tupleLayout: 'columns',
          items: [
            resource('mesh', 'Модель', 'Mesh', wpnGroup),
            u32('unkval', 'Параметр модели (UINT)', 'Mesh parameter (UINT)', wpnGroup),
          ],
          defaultValue: [['', 1]],
        },
      ),
      resources('wpn_tex', 'Текстуры оружия', 'Weapon textures'),
      resources('item_sound', 'Звуки предмета', 'Item sounds', 'sounds'),
      resource('drop_sound', 'Звук падения', 'Drop sound', 'sounds'),
      resource('equip_sound', 'Звук экипировки', 'Equip sound', 'sounds'),
      resource('effect', 'Эффект оружия', 'Weapon effect'),
      u32('random_damage', 'Разброс урона', 'Damage variance'),
      u32('patt', 'Физическая атака', 'Physical attack'),
      u32('matt', 'Магическая атака', 'Magical attack'),
      u32('weapon_type', 'Тип оружия (код)', 'Weapon type (code)'),
      u32('crystal_type', 'Тип кристалла (код)', 'Crystal type (code)'),
      u32('critical', 'Критический удар', 'Critical rate'),
      i32('hit_mod', 'Модификатор точности', 'Accuracy modifier'),
      i32('avoid_mod', 'Модификатор уклонения', 'Evasion modifier'),
      u32('shield_pdef', 'Защита щита', 'Shield defense'),
      u32('shield_rate', 'Шанс блока щитом', 'Shield block rate'),
      u32('speed', 'Скорость атаки', 'Attack speed'),
      u32('mp_consume', 'Расход MP', 'MP cost'),
      u32('SS_count', 'Количество Soulshot', 'Soulshot count'),
      u32('SPS_count', 'Количество Spiritshot', 'Spiritshot count'),
      u32('curvature', 'Curvature (UINT)', 'Curvature (UINT)', 'advanced'),
      rawU32('UNK_4'),
      i32('is_hero', 'Геройское оружие (код)', 'Hero weapon (code)'),
      rawU32('UNK_5'),
      resource('effA', 'Эффект первой модели', 'First mesh effect', wpnGroup),
      field('effB', ['Эффект второй модели', 'Second mesh effect'], 'unicode', wpnGroup, {
        when: secondWeapon,
      }),
      rawFloats('junk1A', 5, wpnGroup),
      field('junk1B', ['junk1B (5 FLOAT32)', 'junk1B (5 FLOAT32)'], 'floatList', wpnGroup, {
        when: secondWeapon,
        length: 5,
      }),
      resource('rangeA', 'Ресурс дальности первой модели', 'First mesh range resource', wpnGroup),
      field(
        'rangeB',
        ['Ресурс дальности второй модели', 'Second mesh range resource'],
        'unicode',
        wpnGroup,
        { when: secondWeapon },
      ),
      rawFloats('junk2A', 6, wpnGroup),
      field('junk2B', ['junk2B (6 FLOAT32)', 'junk2B (6 FLOAT32)'], 'floatList', wpnGroup, {
        when: secondWeapon,
        length: 6,
      }),
      field('junk3', ['junk3 (6 INT)', 'junk3 (6 INT)'], 'intList', 'advanced', { length: 6 }),
      resources('icons', 'Дополнительные иконки (4)', 'Additional icons (4)', 'resources', 4),
    ],
  },
  npcgrp: {
    id: 'npcgrp',
    filename: 'Npcgrp.dat',
    label: ['Модели, эффекты и звуки NPC', 'NPC models, effects and sounds'],
    crcProfile: 'GamekitData413',
    keyFields: ['tag'],
    summaryField: 'class',
    secondaryField: 'mesh',
    fields: [
      field('tag', ['ID NPC (tag)', 'NPC ID (tag)'], 'uint', 'basic', { columnLabel: ['ID', 'ID'] }),
      resource('class', 'Класс NPC', 'NPC class', 'basic'),
      resource('mesh', 'Модель NPC', 'NPC mesh', 'basic'),
      resources('tex1', 'Текстуры 1', 'Textures 1'),
      resources('tex2', 'Текстуры 2', 'Textures 2'),
      field('dtab1', ['dtab1 (UINT[])', 'dtab1 (UINT[])'], 'uintList', 'advanced', { count: 'packed' }),
      field('npc_speed', ['Скорость NPC (FLOAT32)', 'NPC speed (FLOAT32)'], 'float', 'basic'),
      resources('unk0_tab', 'unk0_tab (ресурсы)', 'unk0_tab (resources)', 'advanced'),
      resources('snd1', 'Звуки 1', 'Sounds 1', 'sounds'),
      resources('snd2', 'Звуки 2', 'Sounds 2', 'sounds'),
      resources('snd3', 'Звуки 3', 'Sounds 3', 'sounds'),
      u32(
        'rb_effect_on',
        'Флаг эффекта рейдового босса (UINT)',
        'Raid boss effect flag (UINT)',
        'appearance',
      ),
      field(
        'rb_effect',
        ['Ресурс эффекта рейдового босса', 'Raid boss effect resource'],
        'unicode',
        'appearance',
        { when: raidEffect },
      ),
      field(
        'rb_effect_fl',
        ['Параметр rb_effect_fl (FLOAT32)', 'Parameter rb_effect_fl (FLOAT32)'],
        'float',
        'appearance',
        { when: raidEffect },
      ),
      field('unk1_tab', ['unk1_tab (UINT[])', 'unk1_tab (UINT[])'], 'uintList', 'advanced', {
        count: 'packed',
      }),
      field('unk2_tab', ['unk2_tab (UINT[])', 'unk2_tab (UINT[])'], 'uintList', 'advanced', {
        count: 'packed',
      }),
      resource('effect', 'Эффект NPC', 'NPC effect', 'appearance'),
      // Actual Scryde High Five table: UNICODE icon resource (not the older DDF's UINT UNK_3).
      resource('icon', 'Иконка NPC', 'NPC icon'),
      field('sound_rad', ['Радиус звука', 'Sound radius'], 'float', 'sounds'),
      field('sound_vol', ['Громкость звука', 'Sound volume'], 'float', 'sounds'),
      field('sound_rnd', ['sound_rnd (FLOAT32)', 'sound_rnd (FLOAT32)'], 'float', 'sounds'),
      field('quest_be', ['quest_be (UINT)', 'quest_be (UINT)'], 'uint', 'advanced'),
      field('class_lim', ['class_lim_? (UINT)', 'class_lim_? (UINT)'], 'uint', 'advanced'),
      field('npcend', ['npcend (ASCF[])', 'npcend (ASCF[])'], 'tupleList', 'advanced', {
        count: 'u32',
        items: [field('text', ['Строка (ASCF)', 'String (ASCF)'], 'ascf', 'advanced')],
      }),
      rawU32('UNK_2'),
    ],
  },
} as const satisfies Record<string, StructuredDescriptor>
