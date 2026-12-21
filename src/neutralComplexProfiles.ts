import {
  field,
  type StructuredDescriptor,
  type StructuredField,
  type StructuredGroup,
} from './structuredSchema.ts'

// Four legacy Scryde DDFs were independently verified with l2disasm/l2asm.
// AdditionalItemgrp has no supplied DDF: its counted 56-byte records each
// contain fourteen independently preserved UINT32 words. The first is a
// unique item identifier; do not infer meanings for the remaining words.
const id = field('id', ['ID предмета', 'Item ID'], 'uint')
const rawUint = (key: string) => field(key, [key + ' (UINT)', key + ' (UINT)'], 'uint', 'advanced')
const unicode = (key: string, ru: string, en: string, group: StructuredGroup = 'basic') =>
  field(key, [ru, en], 'unicode', group)
const unicodeList = (
  key: string,
  ru: string,
  en: string,
  group: StructuredGroup = 'basic',
  length?: number,
) => field(key, [ru, en], 'unicodeList', group, length !== undefined ? { length } : { count: 'u32' })
const hiddenCount = (key: string, countOf: string) =>
  field(key, [key, key], 'uint', 'advanced', { countOf })
const externalUnicodeList = (key: string, ru: string, en: string, from: string) =>
  field(key, [ru, en], 'unicodeList', 'sounds', { count: { from } })
const packedByteList = (key: string, ru: string, en: string) =>
  field(key, [ru, en], 'byteList', 'advanced', { count: 'packed' })

// Clothing slots repeat the same six independently counted lists; the two
// identically named *_tab_byte fields in the legacy DDF are physically distinct.
function clothing(slot: string, ru: string, en: string): StructuredField[] {
  return [
    unicodeList(slot + '_mesh', `Модели: ${ru}`, `${en}: meshes`, 'appearance'),
    unicodeList(slot + '_tex', `Текстуры: ${ru}`, `${en}: textures`, 'appearance'),
    unicodeList(slot + '_mesh_add', `Доп. модели: ${ru}`, `${en}: additional meshes`, 'appearance'),
    unicodeList(slot + '_tex_add', `Доп. текстуры: ${ru}`, `${en}: additional textures`, 'appearance'),
    packedByteList(slot + '_tab_byte_1', `${ru}: байты 1`, `${en}: bytes 1`),
    packedByteList(slot + '_tab_byte_2', `${ru}: байты 2`, `${en}: bytes 2`),
  ]
}

const additionalWords = Array.from({ length: 13 }, (_, index) => {
  const key = 'word_' + String(index + 1).padStart(2, '0')
  return field(
    key,
    [key + ' (UINT32)', key + ' (UINT32)'],
    'uint',
    'advanced',
    index === 12 ? { defaultValue: 0xffffffff } : {},
  )
})

export const neutralComplexProfiles = {
  additionalitemgrp: {
    id: 'additionalitemgrp',
    filename: 'AdditionalItemgrp.dat',
    label: ['Дополнительные данные предметов', 'Additional item data'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'word_03',
    secondaryField: 'word_13',
    fields: [id, ...additionalWords],
  },
  etcitemgrp: {
    id: 'etcitemgrp',
    filename: 'etcitemgrp.dat',
    label: ['Ресурсы прочих предметов', 'Miscellaneous item resources'],
    crcProfile: 'GamekitData413',
    keyFields: ['id'],
    listKeyFields: ['id', 'tag'],
    summaryField: 'icon',
    secondaryField: 'drop_mesh1',
    fields: [
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: 2 }),
      id,
      field('drop_type', ['Тип падения', 'Drop type'], 'uint'),
      field('drop_anim_type', ['Тип анимации падения', 'Drop animation type'], 'uint'),
      field('drop_radius', ['Радиус падения', 'Drop radius'], 'uint'),
      field('drop_height', ['Высота падения', 'Drop height'], 'uint'),
      rawUint('UNK_0'),
      unicode('drop_mesh1', 'Модель падения 1', 'Drop mesh 1', 'resources'),
      unicode('drop_mesh2', 'Модель падения 2', 'Drop mesh 2', 'resources'),
      unicode('drop_mesh3', 'Модель падения 3', 'Drop mesh 3', 'resources'),
      unicode('drop_tex1', 'Текстура падения 1', 'Drop texture 1', 'resources'),
      unicode('drop_tex2', 'Текстура падения 2', 'Drop texture 2', 'resources'),
      unicode('drop_tex3', 'Текстура падения 3', 'Drop texture 3', 'resources'),
      unicode('drop_extratex1', 'Доп. текстура падения', 'Additional drop texture', 'resources'),
      field('newdata', ['newdata (8 UINT)', 'newdata (8 UINT)'], 'uintList', 'advanced', { length: 8 }),
      unicodeList('icon', 'Иконки (5)', 'Icons (5)', 'resources', 5),
      field('durability', ['Прочность', 'Durability'], 'int'),
      field('weight', ['Вес', 'Weight'], 'uint'),
      field('material', ['Код материала', 'Material code'], 'uint'),
      field('crystallizable', ['Кристаллизация (код)', 'Crystallizable (code)'], 'uint'),
      rawUint('UNK_1'),
      field('UNK_2_tab', ['UNK_2_tab (UINT[])', 'UNK_2_tab (UINT[])'], 'uintList', 'advanced', {
        count: 'u32',
      }),
      rawUint('UNK_3'),
      unicode('fort', 'fort (ресурс)', 'fort (resource)', 'advanced'),
      // MTX stores separate mesh and texture arrays, each with its own UINT32 count.
      unicodeList('mesh_tex_pair_mesh', 'Модели предмета', 'Item meshes', 'resources'),
      unicodeList('mesh_tex_pair_tex', 'Текстуры предмета', 'Item textures', 'resources'),
      unicode('item_sound', 'Звук предмета', 'Item sound', 'sounds'),
      unicode('equip_sound', 'Звук экипировки', 'Equip sound', 'sounds'),
      field('stackable', ['Stackable (код)', 'Stackable (code)'], 'uint'),
      field('family', ['Группа предмета (код)', 'Item family (code)'], 'uint'),
      field('grade', ['Грейд (код)', 'Grade (code)'], 'uint'),
    ],
  },
  chargrp: {
    id: 'chargrp',
    filename: 'chargrp.dat',
    label: ['Модели и звуки персонажей', 'Character meshes and sounds'],
    crcProfile: 'Lineage2Ver413',
    // The DDF specifies seventeen records without a stored count. The last
    // record has an empty name; order is the only stable complete identity.
    recordCount: 17,
    keyFields: ['ordinal'],
    summaryField: 'name',
    secondaryField: 'attack_eff',
    fields: [
      field('ordinal', ['Позиция', 'Position'], 'uint', 'basic', { virtual: true }),
      unicodeList('hair_tab', 'Модели волос (300)', 'Hair resources (300)', 'appearance', 300),
      unicodeList('face_mesh', 'Модели лица', 'Face meshes', 'appearance'),
      unicodeList('face_tex', 'Текстуры лица', 'Face textures', 'appearance'),
      field('void_1', ['Зарезервировано (360 байт)', 'Reserved (360 bytes)'], 'bytes', 'advanced', {
        length: 360,
      }),
      ...clothing('glove', 'перчатки', 'Gloves'),
      ...clothing('upper', 'торс', 'Upper body'),
      ...clothing('lower', 'ноги', 'Lower body'),
      ...clothing('boot', 'обувь', 'Boots'),
      field('void_2', ['Зарезервировано (90 байт)', 'Reserved (90 bytes)'], 'bytes', 'advanced', {
        length: 90,
      }),
      unicode('attack_eff', 'Эффект атаки', 'Attack effect'),
      rawUint('walkanimframe'),
      // Three counts precede all three lists, not one count before each list.
      hiddenCount('cnt_att', 'snd_att'),
      hiddenCount('cnt_def', 'snd_def'),
      hiddenCount('cnt_dmg', 'snd_dmg'),
      externalUnicodeList('snd_att', 'Звуки атаки', 'Attack sounds', 'cnt_att'),
      externalUnicodeList('snd_def', 'Звуки защиты', 'Defense sounds', 'cnt_def'),
      externalUnicodeList('snd_dmg', 'Звуки получения урона', 'Damage sounds', 'cnt_dmg'),
      unicodeList('voice_snd_hand', 'Голос: без оружия', 'Voice: unarmed', 'voice'),
      unicodeList('voice_snd_1hs', 'Голос: одноручное оружие', 'Voice: one-handed weapon', 'voice'),
      unicodeList('voice_snd_2hs', 'Голос: двуручное оружие', 'Voice: two-handed weapon', 'voice'),
      unicodeList('voice_snd_dual', 'Голос: парное оружие', 'Voice: dual weapons', 'voice'),
      unicodeList('voice_snd_pole', 'Голос: древковое оружие', 'Voice: polearm', 'voice'),
      ...Array.from({ length: 6 }, (_, index) => {
        const n = index + 1
        return unicodeList('voice_snd_reserve' + n, `Резервные звуки ${n}`, `Reserved sounds ${n}`, 'voice')
      }),
      rawUint('final'),
      field('name', ['Имя набора', 'Set name'], 'ascf'),
      field('UNK', ['UNK (3 INT)', 'UNK (3 INT)'], 'intList', 'advanced', { length: 3 }),
      unicodeList('p1', 'p1 (ресурсы)', 'p1 (resources)', 'advanced'),
      unicodeList('p2', 'p2 (ресурсы)', 'p2 (resources)', 'advanced'),
    ],
  },
  'recipe-c': {
    id: 'recipe-c',
    filename: 'Recipe-c.dat',
    label: ['Рецепты и материалы', 'Recipes and materials'],
    crcProfile: 'GamekitData413',
    // id_recipe is not a unique identifier (5008 repeats), while id_mk is.
    keyFields: ['id_mk'],
    listKeyFields: ['id_mk', 'id_recipe'],
    summaryField: 'name',
    secondaryField: 'id_item',
    fields: [
      field('name', ['Имя рецепта', 'Recipe name'], 'ascf'),
      field('id_mk', ['ID создания', 'Craft ID'], 'uint', 'basic', { columnLabel: ['ID', 'ID'] }),
      field('id_recipe', ['ID рецепта', 'Recipe ID'], 'uint'),
      field('level', ['Уровень', 'Level'], 'uint'),
      field('id_item', ['ID результата', 'Result item ID'], 'uint'),
      field('count', ['Количество результата', 'Result quantity'], 'uint'),
      field('mp_cost', ['Расход MP', 'MP cost'], 'uint'),
      field('success_rate', ['Шанс успеха', 'Success rate'], 'uint'),
      // MAT2 = signed count, independent signed extra, then signed item/count pairs.
      hiddenCount('materials_count', 'materials'),
      field('materials_extra', ['MAT2 extra (INT)', 'MAT2 extra (INT)'], 'int', 'materials'),
      field(
        'materials',
        ['Материалы (ID и количество)', 'Materials (ID and quantity)'],
        'tupleList',
        'materials',
        {
          count: { from: 'materials_count' },
          items: [
            field('id', ['ID материала', 'Material ID'], 'int'),
            field('count', ['Количество', 'Quantity'], 'int'),
          ],
        },
      ),
    ],
  },
  vehiclepartsgrp: {
    id: 'vehiclepartsgrp',
    filename: 'vehiclepartsgrp.dat',
    label: ['Детали транспорта', 'Vehicle parts'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'name',
    fields: [
      field('id', ['ID детали', 'Part ID'], 'uint'),
      unicode('name', 'Ресурс детали', 'Part resource'),
      field('tab1', ['tab1 (INT[])', 'tab1 (INT[])'], 'intList', 'advanced', { count: 'packed' }),
      field('tab2', ['tab2 (INT[])', 'tab2 (INT[])'], 'intList', 'advanced', { count: 'packed' }),
      rawUint('unk1'),
      rawUint('unk2'),
      unicodeList('mshtex_mesh', 'Модели детали', 'Part meshes', 'resources'),
      unicodeList('mshtex_tex', 'Текстуры детали', 'Part textures', 'resources'),
      unicodeList('sounds', 'Основные звуки (5)', 'Primary sounds (5)', 'sounds', 5),
      unicodeList('sounds2', 'Дополнительные звуки', 'Additional sounds', 'sounds'),
    ],
  },
} as const satisfies Record<string, StructuredDescriptor>
