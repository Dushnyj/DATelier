import type { GamekitCrcProfile } from './gamekit413.ts'
import {
  structuredProfiles,
  isStructuredProfile,
  getStructuredProfile,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import type { Translate } from './model.ts'

type Label = readonly [string, string]
type TextProfileDescriptor = {
  id: string
  label: Label
  recordLabel: Label
  field: 'name' | 'string'
  crcProfile: GamekitCrcProfile
}
export const textProfiles = {
  sysstring: {
    id: 'sysstring',
    label: ['Строки интерфейса', 'Interface strings'],
    recordLabel: ['Строка интерфейса', 'Interface string'],
    field: 'name',
    crcProfile: 'GamekitData413',
  },
  npcstring: {
    id: 'npcstring',
    label: ['Строки NPC', 'NPC strings'],
    recordLabel: ['Текст', 'Text'],
    field: 'string',
    crcProfile: 'GamekitData413',
  },
  classinfo: {
    id: 'classinfo',
    label: ['Информация о классах', 'Class information'],
    recordLabel: ['Название / описание', 'Name / description'],
    field: 'name',
    crcProfile: 'Lineage2Ver413',
  },
  instantzonedata: {
    id: 'instantzonedata',
    label: ['Названия инстансов', 'Instance zone names'],
    recordLabel: ['Название', 'Name'],
    field: 'name',
    crcProfile: 'Lineage2Ver413',
  },
} as const satisfies Record<string, TextProfileDescriptor>
export type TextProfileId = keyof typeof textProfiles
export type ProfileId = 'systemmsg' | TextProfileId | StructuredProfileId
export type TextProfile = Omit<TextProfileDescriptor, 'id'> & { id: TextProfileId }
export const profileIds: ProfileId[] = [
  'systemmsg',
  ...(Object.keys(textProfiles) as TextProfileId[]),
  ...(Object.keys(structuredProfiles) as StructuredProfileId[]),
]
export const systemProfileLabel: Label = ['Системные сообщения', 'System messages']
export function isTextProfile(id: unknown): id is TextProfileId {
  return typeof id === 'string' && Object.hasOwn(textProfiles, id)
}
export const getTextProfile = (id: TextProfileId): TextProfile => textProfiles[id]
export function profileForFilename(name: string): ProfileId | undefined {
  const match = /^([a-z0-9]+)-(?:e|ru)(?:-[^.]*)?\.(?:dat|txt|tsv|json)$/i.exec(name)
  const id = match?.[1].toLowerCase()
  return id === 'systemmsg' || isTextProfile(id) || isStructuredProfile(id) ? id : undefined
}
export const profileLabel = (id: ProfileId, t: Translate) =>
  id === 'systemmsg'
    ? t(...systemProfileLabel)
    : isTextProfile(id)
      ? t(...getTextProfile(id).label)
      : t(...getStructuredProfile(id).label)
export const originalNames = profileIds.flatMap((id) => [id + '-e.dat', id + '-ru.dat'])
