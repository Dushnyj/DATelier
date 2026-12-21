import { BinaryReader, BinaryWriter, safePackageSize, type AscfValue } from './binary.ts'
import { latin, MAX_BYTES, MAX_ROWS, MAX_TEXT, u32, type Translate } from './model.ts'
import {
  getStructuredProfile,
  type StructuredField,
  type StructuredProfile,
  type StructuredProfileId,
  type StructuredValue,
} from './structuredProfiles.ts'

export type { StructuredValue } from './structuredProfiles.ts'

/** Actual key (ID, or ID:level) is exposed as a string and is not written separately. */
export type StructuredRow = { id: string; values: Record<string, StructuredValue> }
export const MAX_UNICODE_TEXT = Math.floor((MAX_BYTES - 4) / 2)
export const MAX_STRUCTURED_LIST = MAX_ROWS

export function structuredKey(profile: StructuredProfileId, values: StructuredRow['values']) {
  return getStructuredProfile(profile)
    .keyFields.map((field) => {
      const n = values[field]
      if (!u32(n)) throw Error('Invalid key: ' + field)
      return String(n)
    })
    .join(':')
}

export function structuredValueEqual(a?: StructuredValue, b?: StructuredValue) {
  if (a === b) return true
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i])
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(b))
    return a.text === b.text && a.mode === b.mode && a.terminated === b.terminated
  return false
}

export function cloneStructuredValue(value: StructuredValue): StructuredValue {
  if (Array.isArray(value)) return value.slice()
  if (typeof value === 'object') return { ...value }
  return value
}

export function sameStructured(a: StructuredRow, b?: StructuredRow) {
  if (a === b) return true
  if (!b || a.id !== b.id) return false
  const keys = Object.keys(a.values)
  return (
    keys.length === Object.keys(b.values).length &&
    keys.every((key) => structuredValueEqual(a.values[key], b.values[key]))
  )
}

export function structuredText(value: StructuredValue | undefined): string {
  if (value === undefined) return ''
  if (Array.isArray(value)) return value.join(', ')
  return typeof value === 'object' ? value.text : String(value)
}

function initialValue(field: StructuredField): StructuredValue {
  if (field.defaultValue !== undefined) return cloneStructuredValue(field.defaultValue)
  switch (field.kind) {
    case 'uint':
    case 'int':
    case 'byte':
      return 0
    case 'ascf':
      return { text: '', mode: 'u', terminated: false }
    case 'unicode':
      return ''
    case 'bytes':
    case 'rgb':
      return new Array<number>(field.length!).fill(0)
    case 'unicodeList':
      return []
  }
}

export function createStructuredRow(
  profile: StructuredProfileId,
  keyValues: readonly number[],
  from?: StructuredRow,
  existing?: readonly StructuredRow[],
): StructuredRow {
  const definition = getStructuredProfile(profile)
  if (keyValues.length !== definition.keyFields.length || [...keyValues].some((value) => !u32(value)))
    throw Error('Invalid record key')
  const values: StructuredRow['values'] = {}
  for (const field of definition.fields)
    values[field.key] = from ? cloneStructuredValue(from.values[field.key]) : initialValue(field)
  // Some schemas store a separate ordinal alongside the stable identity.
  // Suggest a fresh value for a newly added/copied record without ever
  // renumbering existing rows or deriving the value during serialization.
  if (existing)
    for (const field of definition.fields) {
      if (!field.incrementOnCreate || field.kind !== 'uint' || definition.keyFields.includes(field.key))
        continue
      const used = new Set<number>()
      let next = u32(field.defaultValue) ? field.defaultValue : 0
      for (const row of existing) {
        const current = row.values[field.key]
        if (!u32(current)) continue
        used.add(current)
        next = Math.max(next, current + 1)
      }
      if (!u32(next)) {
        next = 0
        while (used.has(next)) next++
      }
      values[field.key] = next
    }
  definition.keyFields.forEach((key, index) => {
    values[key] = keyValues[index]
  })
  return { id: structuredKey(profile, values), values }
}

const i32 = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
const byte = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 255
function unicodeValid(text: unknown, limit: number): text is string {
  return typeof text === 'string' && text.length <= limit && !/[\uD800-\uDFFF]/u.test(text)
}

// Validate the exact serialized value and compute its size. This also ensures
// that edited ASCF encodings cannot silently truncate non-Latin-1 text,
// independent set counters cannot overwrite list lengths, and JSON imports
// cannot smuggle partially typed or unknown fields into the serializer.
function fieldSize(field: StructuredField, value: StructuredValue, fail: () => never): number {
  switch (field.kind) {
    case 'uint':
      if (!u32(value)) fail()
      return 4
    case 'int':
      if (!i32(value)) fail()
      return 4
    case 'byte':
      if (!byte(value)) fail()
      return 1
    case 'ascf': {
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).length !== 3 ||
        !Object.hasOwn(value, 'text') ||
        !Object.hasOwn(value, 'mode') ||
        !Object.hasOwn(value, 'terminated')
      )
        return fail()
      if (
        !unicodeValid(value.text, MAX_TEXT) ||
        (value.mode !== 'a' && value.mode !== 'u') ||
        typeof value.terminated !== 'boolean'
      )
        return fail()
      // A few original records have two trailing NULs (one is retained in text).
      // The final NUL byte(s) will always be decoded as the terminator.
      if ((value.mode === 'a' && !latin(value.text)) || (!value.terminated && value.text.endsWith('\0')))
        return fail()
      const n = value.text.length + Number(value.terminated)
      return (n > 63 ? 2 : 1) + n * (value.mode === 'u' ? 2 : 1)
    }
    case 'unicode':
      if (!unicodeValid(value, MAX_UNICODE_TEXT)) return fail()
      return 4 + value.length * 2
    case 'rgb':
    case 'bytes':
      if (
        !Array.isArray(value) ||
        value.length !== field.length ||
        [...value].some((entry) => !byte(entry))
      )
        return fail()
      return value.length
    case 'unicodeList': {
      if (!Array.isArray(value) || value.length > MAX_STRUCTURED_LIST) return fail()
      let size = 4
      for (const text of value) {
        if (!unicodeValid(text, MAX_UNICODE_TEXT)) return fail()
        size += 4 + text.length * 2
        if (size > MAX_BYTES) return fail()
      }
      return size
    }
  }
}

function rowSize(row: StructuredRow, schema: StructuredProfile, t: Translate): number {
  const fail = (field: string): never => {
    throw Error(
      t('Неверная запись ', 'Invalid record ') +
        schema.id +
        ' #' +
        (typeof row?.id === 'string' ? row.id : '?') +
        ': ' +
        field,
    )
  }
  if (
    !row ||
    typeof row !== 'object' ||
    !row.values ||
    typeof row.values !== 'object' ||
    Array.isArray(row.values) ||
    typeof row.id !== 'string' ||
    Object.keys(row).length !== 2 ||
    Object.keys(row.values).length !== schema.fields.length
  )
    return fail('key / fields')
  let size = 0
  for (const field of schema.fields) {
    if (!Object.hasOwn(row.values, field.key)) fail(field.key)
    size += fieldSize(field, row.values[field.key], () => fail(field.key))
    if (size > MAX_BYTES - 4 - safePackageSize) fail(t('Размер строки', 'Record size'))
  }
  if (row.id !== structuredKey(schema.id, row.values)) fail(t('Составной ключ', 'Record key'))
  return size
}

/** Size of the validated record; does not include count or SafePackage trailer. */
export function validateStructuredRow(row: StructuredRow, profile: StructuredProfileId, t: Translate) {
  return rowSize(row, getStructuredProfile(profile), t)
}

export function validateStructuredRows(
  rows: readonly StructuredRow[],
  profile: StructuredProfileId,
  t: Translate,
) {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS)
    throw Error(t('Допустимо до 100 000 строк.', 'Up to 100,000 rows allowed.'))
  const schema = getStructuredProfile(profile)
  let size = 4 + safePackageSize
  const ids = new Set<string>()
  for (const row of rows) {
    size += rowSize(row, schema, t)
    if (ids.has(row.id)) throw Error(t('Повтор ключа: ', 'Duplicate key: ') + row.id)
    ids.add(row.id)
    if (size > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  }
  return size
}

function minimumFieldSize(field: StructuredField): number {
  switch (field.kind) {
    case 'byte':
    case 'ascf':
      return 1
    case 'bytes':
    case 'rgb':
      return field.length!
    default:
      return 4
  }
}

function readValue(input: BinaryReader, field: StructuredField): StructuredValue {
  switch (field.kind) {
    case 'uint':
      return input.u32()
    case 'int':
      return input.i32()
    case 'byte':
      return input.u8()
    case 'ascf':
      return input.ascf(true)
    case 'unicode':
      return input.unicode(MAX_UNICODE_TEXT)
    case 'bytes':
    case 'rgb':
      return Array.from({ length: field.length! }, () => input.u8())
    case 'unicodeList': {
      const count = input.u32()
      if (count > MAX_STRUCTURED_LIST || count * 4 > input.remaining) throw Error('UNICODE array length')
      return Array.from({ length: count }, () => input.unicode(MAX_UNICODE_TEXT))
    }
  }
}

export function readStructuredTable(
  data: Uint8Array,
  profile: StructuredProfileId,
  t: Translate,
): StructuredRow[] {
  if (data.length > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  const schema = getStructuredProfile(profile)
  const rows: StructuredRow[] = []
  const keys = new Set<string>()
  const min = schema.fields.reduce((sum, field) => sum + minimumFieldSize(field), 0)
  try {
    const input = new BinaryReader(data)
    const count = input.u32()
    if (count > MAX_ROWS || 4 + count * min + safePackageSize > data.length) throw Error('Record count')
    for (let i = 0; i < count; i++) {
      const values: StructuredRow['values'] = {}
      for (const field of schema.fields) values[field.key] = readValue(input, field)
      const id = structuredKey(profile, values)
      const row = { id, values }
      if (keys.has(id)) throw Error(t('Повтор ключа: ', 'Duplicate key: ') + id)
      rowSize(row, schema, t)
      keys.add(id)
      rows.push(row)
    }
    input.expectSafePackage()
  } catch (error) {
    throw Error(
      t('Некорректная структура ', 'Invalid structure ') +
        profile +
        ' (' +
        t('запись ', 'record ') +
        (rows.length + 1) +
        '): ' +
        (error instanceof Error ? error.message : String(error)),
    )
  }
  return rows
}

function writeValue(out: BinaryWriter, field: StructuredField, value: StructuredValue) {
  switch (field.kind) {
    case 'uint':
    case 'int':
      out.u32(value as number)
      break
    case 'byte':
      out.byte(value as number)
      break
    case 'ascf':
      out.ascf(value as AscfValue)
      break
    case 'unicode':
      out.unicode(value as string)
      break
    case 'rgb':
    case 'bytes':
      for (const b of value as number[]) out.byte(b)
      break
    case 'unicodeList':
      out.u32((value as string[]).length)
      for (const text of value as string[]) out.unicode(text)
      break
  }
}

export function writeStructuredTable(
  rows: readonly StructuredRow[],
  profile: StructuredProfileId,
  t: Translate,
): Uint8Array {
  const size = validateStructuredRows(rows, profile, t)
  const schema = getStructuredProfile(profile)
  const out = new BinaryWriter(size)
  out.u32(rows.length)
  for (const row of rows) for (const field of schema.fields) writeValue(out, field, row.values[field.key])
  out.writeSafePackage()
  return out.finish()
}
