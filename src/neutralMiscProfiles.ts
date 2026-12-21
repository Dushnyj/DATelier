import { field, type StructuredDescriptor, type StructuredField } from './structuredSchema.ts'

const id = field('id', ['ID', 'ID'], 'uint')
const ordinal = field('ordinal', ['Порядок записи', 'Record position'], 'uint', 'basic', {
  virtual: true,
})
const uint = (key: string) => field(key, [key + ' (UINT)', key + ' (UINT)'], 'uint', 'advanced')
const int = (key: string, group: 'basic' | 'advanced' = 'advanced') =>
  field(key, [key + ' (INT)', key + ' (INT)'], 'int', group)
const float = (key: string, group: 'basic' | 'advanced' = 'advanced') =>
  field(key, [key + ' (FLOAT)', key + ' (FLOAT)'], 'float', group)
const resource = (key: string, label: readonly [string, string]) => field(key, label, 'unicode')

// For the hair meshes, the Scryde DDF names 15 blocks of three floats and
// three signed integers. The game-side character mapping has not been
// established; identify the blocks exactly by their DDF suffixes.
const hairBlocks: StructuredField[] = Array.from('123456789ABCDEF').flatMap((suffix) => [
  field(
    'floats_' + suffix,
    ['floats_' + suffix + ' (FLOAT)', 'floats_' + suffix + ' (FLOAT)'],
    'floatList',
    'geometry',
    {
      length: 3,
    },
  ),
  field(
    'ints_' + suffix,
    ['ints_' + suffix + ' (INT)', 'ints_' + suffix + ' (INT)'],
    'intList',
    'geometry',
    {
      length: 3,
    },
  ),
])

export const neutralMiscProfiles = {
  exceptionminimapdata: {
    id: 'exceptionminimapdata',
    filename: 'exceptionminimapdata.dat',
    label: ['Исключения миникарты', 'Minimap exceptions'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'name',
    fields: [
      id,
      field('name', ['Название области', 'Area name'], 'ascf'),
      // No matching Scryde DDF. These eight signed words are physical
      // parameters, not named coordinates until their semantics are known.
      ...Array.from({ length: 8 }, (_, i) => int('int_' + (i + 1), 'basic')),
    ],
  },
  goodsicon: {
    id: 'goodsicon',
    filename: 'goodsicon.dat',
    label: ['Иконки товаров', 'Goods icons'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'icon',
    fields: [id, resource('icon', ['Ресурс иконки', 'Icon resource'])],
  },
  logongrp: {
    id: 'logongrp',
    filename: 'logongrp.dat',
    label: ['Положения при входе', 'Logon positions'],
    crcProfile: 'GamekitData413',
    keyFields: ['ordinal'],
    // Exactly eight uncounted 16-byte records plus SafePackage. The DDF
    // spells these as INT, but every input word forms practical FLOAT32
    // positions/angles. Keep the exact words through FLOAT32 bit values.
    recordCount: 8,
    summaryField: 'x',
    secondaryField: 'y',
    fields: [
      ordinal,
      field('x', ['X', 'X'], 'float', 'coordinates'),
      field('y', ['Y', 'Y'], 'float', 'coordinates'),
      field('z', ['Z', 'Z'], 'float', 'coordinates'),
      field('yaw', ['Yaw', 'Yaw'], 'float', 'coordinates'),
    ],
  },
  mantleexception: {
    id: 'mantleexception',
    filename: 'mantleexception.dat',
    label: ['Исключения плащей', 'Mantle exceptions'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'entries',
    fields: [
      id,
      field('entries', ['Пары индекса и ресурса', 'Index / resource pairs'], 'tupleList', 'basic', {
        count: 'u32',
        items: [
          field('index', ['Индекс (UINT)', 'Index (UINT)'], 'uint'),
          field('resource', ['Ресурс (ASCF)', 'Resource (ASCF)'], 'ascf'),
        ],
      }),
    ],
  },
  posteffectdata: {
    id: 'posteffectdata',
    filename: 'posteffectdata.dat',
    label: ['Эффекты постобработки', 'Post-processing effects'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'name',
    fields: [
      id,
      resource('name', ['Название эффекта', 'Effect name']),
      // No matching DDF. Nonzero original values distinguish these floats
      // from integer codes; neutral names leave the remaining meanings open.
      uint('word_1'),
      uint('word_2'),
      float('float_3', 'basic'),
      uint('word_4'),
      ...Array.from({ length: 6 }, (_, i) => float('float_' + (i + 5), 'basic')),
      uint('word_11'),
      uint('word_12'),
    ],
  },
  charcreategrp: {
    id: 'charcreategrp',
    filename: 'charcreategrp.dat',
    label: ['Создание персонажа', 'Character creation'],
    crcProfile: 'Lineage2Ver413',
    recordCount: 20,
    keyFields: ['ordinal'],
    summaryField: 'flts',
    secondaryField: 'ints',
    fields: [
      ordinal,
      field('flts', ['Параметры (flts)', 'Parameters (flts)'], 'floatList', 'basic', {
        length: 4,
      }),
      field('ints', ['Параметры (ints)', 'Parameters (ints)'], 'intList', 'basic', { length: 6 }),
    ],
  },
  sceneplayerdata: {
    id: 'sceneplayerdata',
    filename: 'sceneplayerdata.dat',
    label: ['Игровые сцены', 'Scene player'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'str',
    secondaryField: 'dat',
    fields: [
      id,
      resource('str', ['Ресурс сцены (str)', 'Scene resource (str)']),
      field('dat', ['Параметр dat (FLOAT)', 'Parameter dat (FLOAT)'], 'float'),
    ],
  },
  ridedata: {
    id: 'ridedata',
    filename: 'ridedata.dat',
    label: ['Положения при езде', 'Ride positions'],
    crcProfile: 'GamekitData413',
    // Original tag and bone name both repeat, whereas the DDF HEX word
    // 'extra' is unique in all 70 records.
    keyFields: ['extra'],
    listKeyFields: ['extra', 'tag'],
    summaryField: 'name',
    fields: [
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint'),
      field('extra', ['Extra (UINT/HEX)', 'Extra (UINT/HEX)'], 'uint'),
      resource('name', ['Имя кости / ресурс (name)', 'Bone / resource name']),
      field(
        'floats',
        ['Параметры положения (119 FLOAT)', 'Position parameters (119 FLOAT)'],
        'floatList',
        'basic',
        {
          length: 119,
        },
      ),
    ],
  },
  transformdata: {
    id: 'transformdata',
    filename: 'transformdata.dat',
    label: ['Трансформации', 'Transformations'],
    crcProfile: 'GamekitData413',
    // id=20001 occurs twice for each bin, with val1=131 and val1=138.
    // Keep both distinct rather than collapsing these four rows.
    keyFields: ['id', 'bin', 'val1'],
    summaryField: 'str1',
    secondaryField: 'str2',
    fields: [
      id,
      field('bin', ['bin (UINT)', 'bin (UINT)'], 'uint'),
      field('val1', ['val1 (UINT)', 'val1 (UINT)'], 'uint'),
      uint('val2'),
      resource('str1', ['Ресурс str1', 'Resource str1']),
      resource('str2', ['Ресурс str2', 'Resource str2']),
      ...['unk1', 'unk2', 'unk3', 'unk4'].map(uint),
    ],
  },
  hairaccessorylocgrp: {
    id: 'hairaccessorylocgrp',
    filename: 'Hairaccessorylocgrp.dat',
    label: ['Положения аксессуаров', 'Accessory positions'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['name'],
    summaryField: 'name',
    secondaryField: 'floats_1',
    fields: [resource('name', ['Имя ресурса', 'Resource name']), ...hairBlocks],
  },
} as const satisfies Record<string, StructuredDescriptor>
