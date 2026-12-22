import { field, type StructuredDescriptor, type StructuredGroup } from './structuredSchema.ts'

// Standard Lineage2Ver413 tables, verified with the original Scryde DDFs.
// New Gamekit envelopes use canonical CRC, because the reference files had
// standard envelopes and cannot establish a legacy Gamekit checksum convention.
// Unknown fields retain their physical types; their game semantics are not inferred.
const uint = (key: string, ru: string, en: string, group: StructuredGroup = 'basic') =>
  field(key, [ru, en], 'uint', group)
const unknownUint = (key: string) => uint(key, key + ' (UINT)', key + ' (UINT)', 'advanced')
const text = (key: string, ru: string, en: string, group: StructuredGroup = 'basic', multiline = false) =>
  field(key, [ru, en], 'ascf', group, { multiline })
const float = (key: string, ru: string, en: string, group: StructuredGroup = 'coordinates') =>
  field(key, [ru, en], 'float', group)
const intList = (key: string, ru: string, en: string, group: StructuredGroup) =>
  field(key, [ru, en], 'intList', group, { count: 'packed' })

export const lineageWorldProfiles = {
  additionaleffect: {
    id: 'additionaleffect',
    filename: 'additionaleffect.dat',
    label: ['Дополнительные эффекты', 'Additional effects'],
    crcProfile: 'GamekitData413',
    keyFields: ['val'],
    summaryField: 'name',
    fields: [uint('val', 'ID эффекта', 'Effect ID'), text('name', 'Ресурс эффекта', 'Effect resource')],
  },
  zonename: {
    id: 'zonename',
    label: ['Названия зон', 'Zone names'],
    crcProfile: 'GamekitData413',
    keyFields: ['nbr'],
    summaryField: 'zone_name',
    secondaryField: 'map',
    fields: [
      uint('nbr', 'ID зоны', 'Zone ID'),
      uint('zone_color_id', 'Код цвета зоны', 'Zone color ID'),
      uint('x_world_grid', 'Сетка мира X', 'World grid X', 'geometry'),
      uint('y_world_grid', 'Сетка мира Y', 'World grid Y', 'geometry'),
      float('top_z', 'Верхняя граница Z', 'Upper Z bound', 'geometry'),
      float('bottom_z', 'Нижняя граница Z', 'Lower Z bound', 'geometry'),
      text('zone_name', 'Название зоны', 'Zone name'),
      field('coords', ['Координаты (6 INT)', 'Coordinates (6 INT)'], 'intList', 'geometry', { length: 6 }),
      float('unk02', 'unk02 (FLOAT)', 'unk02 (FLOAT)', 'advanced'),
      text('map', 'Ресурс карты', 'Map resource'),
      unknownUint('dupa'),
    ],
  },
  questname: {
    id: 'questname',
    label: ['Названия и описания квестов', 'Quest names and descriptions'],
    crcProfile: 'GamekitData413',
    // Both locales store a unique row per quest and progression stage.
    // The UINT stage may contain the genuine sentinel 4294967295.
    keyFields: ['quest_id', 'quest_prog'],
    summaryField: 'main_name',
    secondaryField: 'prog_name',
    fields: [
      field('tag', ['Tag (UINT)', 'Tag (UINT)'], 'uint', 'advanced', { defaultValue: 1 }),
      field('quest_id', ['ID квеста', 'Quest ID'], 'uint', 'basic', { columnLabel: ['ID', 'ID'] }),
      field('quest_prog', ['Этап квеста (код)', 'Quest stage (code)'], 'uint', 'basic', {
        columnLabel: ['Этап', 'Stage'],
      }),
      text('main_name', 'Название квеста', 'Quest name'),
      text('prog_name', 'Название этапа', 'Stage name'),
      text('description', 'Описание этапа', 'Stage description', 'description', true),
      // The counts are physically independent; several real rows have unequal
      // item and quantity lengths. Never zip, pad or truncate these lists.
      intList('items', 'ID предметов задачи', 'Objective item IDs', 'objectives'),
      intList('num_items', 'Количество предметов', 'Item quantities', 'objectives'),
      float('quest_x', 'Цель: X', 'Objective: X'),
      float('quest_y', 'Цель: Y', 'Objective: Y'),
      float('quest_z', 'Цель: Z', 'Objective: Z'),
      uint('lvl_min', 'Минимальный уровень', 'Minimum level', 'requirements'),
      uint('lvl_max', 'Максимальный уровень', 'Maximum level', 'requirements'),
      uint('quest_type', 'Тип квеста (код)', 'Quest type (code)'),
      text('entity_name', 'Объект / NPC', 'Entity / NPC', 'objectives'),
      uint('get_item_in_quest', 'get_item_in_quest (код)', 'get_item_in_quest (code)', 'objectives'),
      unknownUint('UNK_1'),
      unknownUint('UNK_2'),
      uint('contact_npc_id', 'ID контактного NPC', 'Contact NPC ID', 'objectives'),
      float('contact_npc_x', 'Контактный NPC: X', 'Contact NPC: X'),
      float('contact_npc_y', 'Контактный NPC: Y', 'Contact NPC: Y'),
      float('contact_npc_z', 'Контактный NPC: Z', 'Contact NPC: Z'),
      text('restrictions', 'Ограничения (текст)', 'Restrictions (text)', 'requirements', true),
      text('short_description', 'Краткое описание', 'Short description', 'description', true),
      intList('req_class', 'Требуемые классы (коды)', 'Required classes (codes)', 'requirements'),
      intList('req_item', 'Требуемые предметы (ID)', 'Required items (IDs)', 'requirements'),
      uint('clan_pet_quest', 'Клан / питомец (код)', 'Clan / pet quest (code)', 'requirements'),
      uint(
        'req_quest_complete',
        'Требуемый завершённый квест (ID)',
        'Required completed quest (ID)',
        'requirements',
      ),
      unknownUint('UNK_3'),
      uint('area_id', 'ID области', 'Area ID'),
      unknownUint('UNK_4'),
      intList('tab5', 'tab5 (INT[])', 'tab5 (INT[])', 'advanced'),
      intList('tab6', 'tab6 (INT[])', 'tab6 (INT[])', 'advanced'),
      intList('tab7', 'tab7 (INT[])', 'tab7 (INT[])', 'advanced'),
    ],
  },
} as const satisfies Record<string, StructuredDescriptor>
