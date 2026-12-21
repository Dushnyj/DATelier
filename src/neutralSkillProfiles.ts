import {
  field,
  type StructuredDescriptor,
  type StructuredField,
  type StructuredGroup,
} from './structuredSchema.ts'

const id = field('id', ['ID', 'ID'], 'uint')
const skillId = (kind: 'int' | 'uint') =>
  field('skill_id', ['ID умения', 'Skill ID'], kind, 'basic', { columnLabel: ['ID умения', 'Skill ID'] })
const skillLevel = (kind: 'int' | 'uint') => field('skill_level', ['Уровень', 'Level'], kind)

// Duplicate ID/level or NPC/skill pairs occur in the originals, including
// completely identical rows. Occurrence is a virtual, order-based key part,
// not a physical field in either format.
const occurrence = (keys: string[]) =>
  field('occurrence', ['Вхождение', 'Occurrence'], 'uint', 'basic', {
    virtual: true,
    ordinalOf: keys,
    columnLabel: ['№', 'No.'],
  })

const soundEffects = (
  prefix: string,
  ru: string,
  en: string,
  group: StructuredGroup,
): StructuredField[] => [
  ...[1, 2, 3].map((i) =>
    field(`${prefix}_sound_${i}`, [`${ru}: звук ${i}`, `${en}: sound ${i}`], 'unicode', group),
  ),
  ...[1, 2, 3].flatMap((i) => [
    field(`${prefix}_sound_vol_${i}`, [`${ru}: громкость ${i}`, `${en}: volume ${i}`], 'float', group),
    field(`${prefix}_sound_rad_${i}`, [`${ru}: радиус ${i}`, `${en}: radius ${i}`], 'float', group),
  ]),
]

const characterVoices = [
  ['mfighter', 'Человек, воин (м)', 'Human fighter (M)'],
  ['ffighter', 'Человек, воин (ж)', 'Human fighter (F)'],
  ['mdarkelf', 'Тёмный эльф (м)', 'Dark elf (M)'],
  ['fdarkelf', 'Тёмный эльф (ж)', 'Dark elf (F)'],
  ['mdwarf', 'Гном (м)', 'Dwarf (M)'],
  ['fdwarf', 'Гном (ж)', 'Dwarf (F)'],
  ['melf', 'Эльф (м)', 'Elf (M)'],
  ['felf', 'Эльф (ж)', 'Elf (F)'],
  ['mmagic', 'Человек, маг (м)', 'Human mage (M)'],
  ['fmagic', 'Человек, маг (ж)', 'Human mage (F)'],
  ['morc', 'Орк, воин (м)', 'Orc fighter (M)'],
  ['forc', 'Орк, воин (ж)', 'Orc fighter (F)'],
  ['mshaman', 'Орк, шаман (м)', 'Orc shaman (M)'],
  ['fshaman', 'Орк, шаман (ж)', 'Orc shaman (F)'],
  ['mkamael', 'Камаэль (м)', 'Kamael (M)'],
  ['fkamael', 'Камаэль (ж)', 'Kamael (F)'],
] as const

export const neutralSkillProfiles = {
  skillgrp: {
    id: 'skillgrp',
    filename: 'skillgrp.dat',
    label: ['Параметры умений', 'Skill parameters'],
    crcProfile: 'GamekitData413',
    keyFields: ['skill_id', 'skill_level'],
    summaryField: 'icon',
    secondaryField: 'animation',
    fields: [
      skillId('int'),
      skillLevel('int'),
      field('icon_type', ['Тип иконки (icon_type)', 'Icon type (icon_type)'], 'int', 'advanced'),
      field('operate_type', ['Тип действия (operate_type)', 'Operate type (operate_type)'], 'int'),
      field('mp_consume', ['Расход MP', 'MP consumption'], 'int'),
      field('cast_range', ['Дальность', 'Cast range'], 'int'),
      field('cast_style', ['Стиль применения (cast_style)', 'Cast style (cast_style)'], 'int', 'advanced'),
      field('hit_time', ['Время применения (hit_time)', 'Hit time (hit_time)'], 'float'),
      field('is_magic', ['Магическое умение (is_magic)', 'Magic skill (is_magic)'], 'int', 'advanced'),
      field('animation', ['Анимация', 'Animation'], 'unicode', 'resources'),
      field('visual_effect', ['Визуальный эффект', 'Visual effect'], 'unicode', 'resources'),
      field('lite_visual_effect', ['Упрощённый эффект', 'Lite visual effect'], 'unicode', 'resources'),
      field('icon', ['Иконка', 'Icon'], 'unicode', 'resources'),
      field('icon_panel', ['Иконка панели', 'Icon panel'], 'unicode', 'resources'),
      field('is_debuff', ['Дебафф (is_debuff)', 'Debuff (is_debuff)'], 'int', 'advanced'),
      field('enchanted', ['Флаг заточки (enchanted)', 'Enchant flag (enchanted)'], 'int', 'enchant'),
      field('enchant_skill_level', ['Уровень заточки', 'Enchant skill level'], 'int', 'enchant'),
      field('enchant_icon', ['Иконка заточки', 'Enchant icon'], 'ascf', 'enchant'),
      field('hp_consume', ['Расход HP', 'HP consumption'], 'int'),
      field('rumble_self', ['rumble_self (INT)', 'rumble_self (INT)'], 'int', 'advanced'),
      field('rumble_target', ['rumble_target (INT)', 'rumble_target (INT)'], 'int', 'advanced'),
      field('free_param', ['free_param (INT)', 'free_param (INT)'], 'int', 'advanced'),
    ],
  },
  skillsoundgrp: {
    id: 'skillsoundgrp',
    filename: 'skillsoundgrp.dat',
    label: ['Звуки умений', 'Skill sounds'],
    crcProfile: 'GamekitData413',
    keyFields: ['skill_id', 'skill_level', 'occurrence'],
    summaryField: 'spelleffect_sound_1',
    secondaryField: 'spelleffect_sound_2',
    fields: [
      skillId('uint'),
      skillLevel('uint'),
      occurrence(['skill_id', 'skill_level']),
      ...soundEffects('spelleffect', 'Применение', 'Spell effect', 'cast'),
      ...soundEffects('shoteffect', 'Выстрел', 'Shot effect', 'shot'),
      ...soundEffects('expeffect', 'Попадание', 'Explosion effect', 'impact'),
      ...characterVoices.map(([prefix, ru, en]) =>
        field(`${prefix}_sub`, [`${ru} · sub`, `${en} · sub`], 'unicode', 'voice'),
      ),
      ...characterVoices.map(([prefix, ru, en]) =>
        field(`${prefix}_throw`, [`${ru} · throw`, `${en} · throw`], 'unicode', 'voice'),
      ),
      field('mextra_throw', ['mextra_throw (UNICODE)', 'mextra_throw (UNICODE)'], 'unicode', 'voice'),
      field('fextra_throw', ['fextra_throw (UNICODE)', 'fextra_throw (UNICODE)'], 'unicode', 'voice'),
      field('sound_vol', ['Громкость звука', 'Sound volume'], 'float', 'basic'),
      field('sound_rad', ['Радиус звука', 'Sound radius'], 'float', 'basic'),
    ],
  },
  skillsoundsource: {
    id: 'skillsoundsource',
    filename: 'skillsoundsource.dat',
    label: ['Источники звуков умений', 'Skill sound sources'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'source_values',
    fields: [
      id,
      field('source_values', ['Параметры (9 UINT)', 'Parameters (9 UINT)'], 'uintList', 'basic', {
        length: 9,
      }),
    ],
  },
  mobskillanimgrp: {
    id: 'mobskillanimgrp',
    filename: 'mobskillanimgrp.dat',
    label: ['Анимации умений NPC', 'NPC skill animations'],
    crcProfile: 'GamekitData413',
    keyFields: ['npc_id', 'skill_id', 'occurrence'],
    summaryField: 'seq_name',
    secondaryField: 'npc_name',
    fields: [
      field('npc_id', ['ID NPC', 'NPC ID'], 'uint'),
      skillId('uint'),
      occurrence(['npc_id', 'skill_id']),
      field('seq_name', ['Анимация', 'Sequence'], 'unicode'),
      field('skill_name', ['Имя умения', 'Skill name'], 'ascf'),
      field('npc_name', ['Имя NPC', 'NPC name'], 'ascf'),
      field('npc_class', ['Класс NPC', 'NPC class'], 'ascf'),
    ],
  },
  musicinfo: {
    id: 'musicinfo',
    filename: 'musicinfo.dat',
    label: ['Игровая музыка', 'Game music'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'str',
    fields: [
      id,
      field('str', ['Музыкальные ресурсы', 'Music resources'], 'unicodeList', 'basic', { count: 'u32' }),
    ],
  },
  shortcutalias: {
    id: 'shortcutalias',
    filename: 'shortcutalias.dat',
    label: ['Команды горячих клавиш', 'Shortcut commands'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'sCommand',
    fields: [
      id,
      field('sCommand', ['Команда', 'Command'], 'ascf'),
      field('sysString', ['ID SysString', 'SysString ID'], 'uint'),
      field('sysMsg', ['ID SystemMsg', 'SystemMsg ID'], 'uint'),
    ],
  },
  entereventgrp: {
    id: 'entereventgrp',
    filename: 'EnterEventgrp.dat',
    label: ['Эффекты появления', 'Spawn effects'],
    crcProfile: 'Lineage2Ver413',
    keyFields: ['id'],
    summaryField: 'effect_name',
    secondaryField: 'anim_name',
    fields: [
      id,
      field('UNK_0', ['UNK_0 (байт)', 'UNK_0 (byte)'], 'byte', 'advanced'),
      field('skill_sound', ['Звук', 'Skill sound'], 'ascf'),
      field('sound_vol', ['Громкость', 'Sound volume'], 'float'),
      field('sound_rad', ['Радиус звука', 'Sound radius'], 'float'),
      field('isrise', ['isrise (UINT)', 'isrise (UINT)'], 'uint', 'advanced'),
      field('spawn_type', ['Тип появления (spawn_type)', 'Spawn type (spawn_type)'], 'uint', 'advanced'),
      field('effect_name', ['Эффект', 'Effect name'], 'unicode'),
      field('anim_name', ['Анимация', 'Animation name'], 'unicode'),
    ],
  },
} as const satisfies Record<string, StructuredDescriptor>
