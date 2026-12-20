export type Language = 'ru' | 'en'
export type Translate = (ru: string, en: string) => string
export type Layout = 'Interlude' | 'TheSourceOfFlame'
export type Format = 'dat' | 'txt' | 'json'

export const strings = [
  'message',
  'itemSound',
  'sysMsgRef',
  'subMessage',
  'type',
  'screenParam',
  'gfxSubMessage',
  'gfxScreenParam',
] as const
export const numbers = [
  'id',
  'unk0',
  'group',
  'colorR',
  'colorG',
  'colorB',
  'opacity',
  'position',
  'unk11',
  'duration',
  'speed',
  'head',
  'unk2',
] as const
export type StringKey = (typeof strings)[number]
export type NumberKey = (typeof numbers)[number]
export type ModeKey = `${StringKey}Mode`
export type Mode = 'a' | 'u'
export type Row = Record<NumberKey, number> & Record<StringKey, string> & Record<ModeKey, Mode>
export const fields = [...numbers, ...strings, ...strings.map((key) => modeKey(key))]
export const textModes = ['message', 'itemSound', 'sysMsgRef', 'subMessage', 'type'] as const
export const MAX_ROWS = 100000
export const MAX_BYTES = 32 * 1024 * 1024
export const MAX_TEXT = 16382
export const isFlame = (layout: Layout) => layout === 'TheSourceOfFlame'
// Keep the v1 project/binary layout discriminator for compatibility. It is not the client version.
export const layoutLabel = (layout: Layout) =>
  isFlame(layout) ? 'The Source of Flame' : 'High Five (Scryde)'
export function modeKey(key: StringKey): ModeKey {
  return `${key}Mode`
}

// In SystemMsg files, even the columns named rgba[0..3] are stored in BGRA order.
// Rows, JSON projects and all UI controls use the named RGB components instead.
export const bgraOrder = ['colorB', 'colorG', 'colorR', 'opacity'] as const
export const DEFAULT_COLOR = '#B09B79'
export const color = (row: Row) =>
  '#' +
  [row.colorR, row.colorG, row.colorB]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
export const rgb = (hex: string) => ({
  colorR: parseInt(hex.slice(1, 3), 16),
  colorG: parseInt(hex.slice(3, 5), 16),
  colorB: parseInt(hex.slice(5, 7), 16),
})
const defaultPaint = { ...rgb(DEFAULT_COLOR), opacity: 255 }
export const isColored = (row: Row) => bgraOrder.some((key) => row[key] !== defaultPaint[key])

export function blank(id: number): Row {
  return {
    id,
    unk0: 1,
    message: '',
    messageMode: 'u',
    group: 0,
    ...defaultPaint,
    itemSound: '',
    itemSoundMode: 'a',
    sysMsgRef: '',
    sysMsgRefMode: 'a',
    position: 0,
    unk11: 0,
    duration: 0,
    speed: 0,
    head: 0,
    subMessage: '',
    subMessageMode: 'a',
    type: 'none',
    typeMode: 'a',
    unk2: 0,
    screenParam: '',
    screenParamMode: 'a',
    gfxSubMessage: '',
    gfxSubMessageMode: 'a',
    gfxScreenParam: '',
    gfxScreenParamMode: 'a',
  }
}

export function stringPatch(row: Row, key: StringKey, text: string): Partial<Row> {
  const update: Partial<Row> = { [key]: text }
  if (row[modeKey(key)] === 'a' && !latin(text)) update[modeKey(key)] = 'u'
  return update
}
export function defaultMessageMode(rows: readonly Row[], name: string): Mode {
  const nonempty = rows.filter((row) => row.message.length > 0)
  if (nonempty.length) {
    const narrow = nonempty.filter((row) => row.messageMode === 'a').length
    return narrow > nonempty.length / 2 ? 'a' : 'u'
  }
  return /^systemmsg-e(?:[.\-]|$)/i.test(name) ? 'a' : 'u'
}
export const latin = (s: string) => !/[^\u0000-\u00ff]/.test(s)
export const u32 = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 4294967295
export const tokens = (value: string) => value.match(/\$[a-zA-Z]+\d+/g) ?? []
export function missingTokens(original: Row | undefined, current: Row) {
  if (!original) return []
  return ['message', 'subMessage'].flatMap((field) => {
    const key = field as 'message' | 'subMessage'
    const left = [...tokens(current[key])]
    return tokens(original[key]).filter((token) => {
      const index = left.indexOf(token)
      if (index === -1) return true
      left.splice(index, 1)
      return false
    })
  })
}
export function countLabel(n: number, t: Translate) {
  const m = n % 10,
    h = n % 100
  return (
    n +
    ' ' +
    t(
      h >= 11 && h <= 14 ? 'сообщений' : m === 1 ? 'сообщение' : m > 1 && m < 5 ? 'сообщения' : 'сообщений',
      n === 1 ? 'message' : 'messages',
    )
  )
}
export function validate(rows: Row[], layout: Layout, t: Translate) {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS)
    throw Error(t('Допустимо до 100 000 строк.', 'Up to 100,000 rows allowed.'))
  const ids = new Set<number>()
  for (const [index, row] of rows.entries()) {
    const fail = (field: string) => {
      throw Error(t('Ошибка в строке ', 'Invalid row ') + (index + 1) + ' · ' + field)
    }
    if (!row || typeof row !== 'object') fail('SystemMsg')
    for (const key of numbers) if (!u32(row[key])) fail(key)
    if (ids.has(row.id)) fail(t('Повтор ID ', 'Duplicate ID ') + row.id)
    ids.add(row.id)
    for (const c of bgraOrder) if (row[c] > 255) fail(c)
    if (row.position > 8) fail('position')
    if (row.head > 1) fail('head')
    for (const key of strings) {
      const text = row[key],
        mode = row[modeKey(key)]
      if (
        typeof text !== 'string' ||
        text.length > MAX_TEXT ||
        text.includes('\0') ||
        /[\uD800-\uDFFF]/u.test(text)
      )
        fail(key)
      if ((mode !== 'u' && mode !== 'a') || (mode === 'a' && !latin(text))) fail(modeKey(key))
    }
    if (isFlame(layout)) {
      for (const key of ['itemSound', 'sysMsgRef'] as const)
        if (row[key] !== '' && (!/^[1-9]\d*$/.test(row[key]) || !u32(+row[key]))) fail(key + ' ID')
    } else if (row.unk2 || row.screenParam || row.gfxSubMessage || row.gfxScreenParam)
      fail(layoutLabel(layout))
  }
}
export const sets = {
  chat: ['message', 'messageMode'],
  screen: [
    'subMessage',
    'subMessageMode',
    'position',
    'duration',
    'speed',
    'head',
    'screenParam',
    'screenParamMode',
    'gfxSubMessage',
    'gfxSubMessageMode',
    'gfxScreenParam',
    'gfxScreenParamMode',
  ],
  paint: ['colorR', 'colorG', 'colorB', 'opacity'],
  sound: ['itemSound', 'itemSoundMode'],
  meta: ['group', 'type', 'typeMode', 'sysMsgRef', 'sysMsgRefMode', 'unk0', 'unk11', 'unk2'],
} as const satisfies Record<string, readonly (keyof Row)[]>
export type SetName = keyof typeof sets
export const allSets = Object.keys(sets) as SetName[]
const flameOnlyFields = new Set<keyof Row>([
  'unk2',
  'screenParam',
  'screenParamMode',
  'gfxSubMessage',
  'gfxSubMessageMode',
  'gfxScreenParam',
  'gfxScreenParamMode',
])
const stringSoundModes = new Set<keyof Row>(['itemSoundMode', 'sysMsgRefMode'])

/** Compatibility defaults in the shared Row are not encoded in every DAT layout. */
export function isSerializedField(key: keyof Row, layout: Layout): boolean {
  return isFlame(layout) ? !stringSoundModes.has(key) : !flameOnlyFields.has(key)
}

function comparedFields(group: SetName, layout?: Layout): readonly (keyof Row)[] {
  const keys: readonly (keyof Row)[] = sets[group]
  return layout ? keys.filter((key) => isSerializedField(key, layout)) : keys
}
export const same = (a: Row, b?: Row, keys: readonly (keyof Row)[] = fields) =>
  a === b || (!!b && keys.every((k) => a[k] === b[k]))
export const indexRows = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]))

export type Difference = { id: number; base?: Row; other?: Row; changes: SetName[] }
export function diff(base: Row[], other: Row[], groups: SetName[], layout?: Layout): Difference[] {
  const a = indexRows(base),
    b = indexRows(other)
  const ids = new Set([...a.keys(), ...b.keys()])
  const result: Difference[] = []
  const groupKeys = groups.map((group) => ({ group, fields: comparedFields(group, layout) }))
  for (const id of ids) {
    const before = a.get(id),
      after = b.get(id)
    const changes =
      before && after
        ? groupKeys.filter(({ fields }) => !same(before, after, fields)).map(({ group }) => group)
        : groups
    if (changes.length) result.push({ id, base: before, other: after, changes })
  }
  return result.sort((l, r) => l.id - r.id)
}
// Merges only explicitly selected properties. Donor-only records are copied as complete records.
export function merge(base: Row[], changes: Difference[], layout?: Layout) {
  const map = indexRows(base)
  for (const { id, other, changes: keys } of changes) {
    if (!other) continue
    const old = map.get(id)
    if (!old) {
      map.set(id, { ...other })
      continue
    }
    const picked = keys.flatMap((k) => comparedFields(k, layout))
    map.set(id, { ...old, ...Object.fromEntries(picked.map((k) => [k, other[k]])) })
  }
  return [...map.values()]
}
export function changedIds(rows: Row[], baseline: Map<number, Row>) {
  const ids = new Set<number>(),
    removed = new Set(baseline.keys())
  for (const row of rows) {
    removed.delete(row.id)
    if (!same(row, baseline.get(row.id))) ids.add(row.id)
  }
  return { ids, removed, count: ids.size + removed.size }
}
