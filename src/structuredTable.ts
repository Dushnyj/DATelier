import { BinaryReader, BinaryWriter, packedCountSize, safePackageSize, type AscfValue } from './binary.ts'
import { latin, MAX_BYTES, MAX_ROWS, MAX_TEXT, u32, type Translate } from './model.ts'
import {
  getStructuredProfile,
  type Float32Value,
  type StructuredField,
  type StructuredProfile,
  type StructuredProfileId,
  type StructuredValue,
} from './structuredProfiles.ts'

export type { StructuredValue, Float32Value } from './structuredProfiles.ts'

/** Canonical record identity; numeric IDs and command aliases are never extra on-disk fields. */
export type StructuredRow = { id: string; values: Record<string, StructuredValue> }
export const MAX_UNICODE_TEXT = Math.floor((MAX_BYTES - 4) / 2)
export const MAX_STRUCTURED_LIST = MAX_ROWS
export const MAX_STRUCTURED_INT_LIST = MAX_ROWS

const floatView = new DataView(new ArrayBuffer(4))
export function floatFromBits(bits: number): number {
  if (!u32(bits)) throw Error('Invalid FLOAT32 bits')
  floatView.setUint32(0, bits, true)
  return floatView.getFloat32(0, true)
}

export function floatToBits(value: number): number {
  if (typeof value !== 'number') throw Error('Invalid FLOAT32 number')
  floatView.setFloat32(0, value, true)
  return floatView.getUint32(0, true)
}

export function isFloat32Value(value: unknown): value is Float32Value {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    Object.hasOwn(value, 'bits') &&
    u32((value as Float32Value).bits)
  )
}

export function formatFloat32(value: Float32Value): string {
  const number = floatFromBits(value.bits)
  if (Object.is(number, -0)) return '-0'
  if (!Number.isFinite(number)) return String(number)
  // Find a pleasant decimal that rounds back to the same float32 (at most
  // nine significant digits). The bits stay authoritative even for NaNs.
  for (let precision = 1; precision <= 9; precision++) {
    const candidate = Number(number.toPrecision(precision))
    if (floatToBits(candidate) === value.bits) return String(candidate)
  }
  return String(number)
}

function isAscfValue(value: unknown): value is AscfValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const candidate = value as AscfValue
  return (
    Object.keys(candidate).length === 3 &&
    Object.hasOwn(candidate, 'text') &&
    Object.hasOwn(candidate, 'mode') &&
    Object.hasOwn(candidate, 'terminated') &&
    typeof candidate.text === 'string' &&
    (candidate.mode === 'a' || candidate.mode === 'u') &&
    typeof candidate.terminated === 'boolean'
  )
}

function keyComponent(profile: StructuredProfileId, field: StructuredField, value: StructuredValue) {
  const kind = field.kind
  if (kind === 'ascf' || kind === 'unicode') {
    const text = kind === 'ascf' && isAscfValue(value) ? value.text : kind === 'unicode' ? value : undefined
    if (
      !unicodeValid(text, MAX_TEXT) ||
      !text ||
      (profile === 'commandname' && /[\s\u0000-\u001f\u007f-\u009f]/u.test(text))
    )
      throw Error('Invalid text key: ' + field.key)
    return '@' + encodeURIComponent(text)
  }
  if (!(kind === 'int' ? i32(value) : u32(value))) throw Error('Invalid key: ' + field.key)
  return String(value)
}

export function structuredKey(profile: StructuredProfileId, values: StructuredRow['values']) {
  const schema = getStructuredProfile(profile)
  if (schema.singleRecord) return '1' // editor-only identity; never serialized
  return schema.keyFields
    .map((key) =>
      keyComponent(
        profile,
        schema.fields.find((f) => f.key === key)!,
        values[key],
      ),
    )
    .join(':')
}

function ordinalToken(schema: StructuredProfile, field: StructuredField, values: StructuredRow['values']) {
  return (
    field.key +
    ':' +
    (field.ordinalOf ?? [])
      .map((key) =>
        keyComponent(
          schema.id,
          schema.fields.find((f) => f.key === key)!,
          values[key],
        ),
      )
      .join(':')
  )
}

function virtualValues(
  schema: StructuredProfile,
  values: StructuredRow['values'],
  index: number,
  occurrences: Map<string, number>,
) {
  const derived: StructuredRow['values'] = {}
  for (const field of schema.fields)
    if (field.virtual) {
      if (field.ordinalOf?.length) {
        const token = ordinalToken(schema, field, values)
        const occurrence = (occurrences.get(token) ?? 0) + 1
        occurrences.set(token, occurrence)
        derived[field.key] = occurrence
      } else derived[field.key] = index + 1
    }
  return derived
}

/** Derive editor-only ordinal keys from physical row order. No ordinal is written to DAT. */
export function normalizeStructuredOrdinals(
  profile: StructuredProfileId,
  rows: StructuredRow[],
): StructuredRow[] {
  const schema = getStructuredProfile(profile)
  if (!schema.fields.some((f) => f.virtual)) return rows
  const occurrences = new Map<string, number>()
  return rows.map((row, i) => {
    const derived = virtualValues(schema, row.values, i, occurrences)
    if (Object.entries(derived).every(([key, value]) => value === row.values[key])) return row
    const values = { ...row.values, ...derived }
    return { id: structuredKey(profile, values), values }
  })
}

export function structuredValueEqual(a?: StructuredValue, b?: StructuredValue): boolean {
  if (a === b) return true
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => structuredValueEqual(v, b[i]))
  if (isFloat32Value(a) && isFloat32Value(b)) return a.bits === b.bits
  if (isAscfValue(a) && isAscfValue(b))
    return a.text === b.text && a.mode === b.mode && a.terminated === b.terminated
  return false
}

export function cloneStructuredValue(value: StructuredValue): StructuredValue {
  if (Array.isArray(value)) return value.map(cloneStructuredValue)
  if (value !== null && typeof value === 'object') return { ...value }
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
  if (value == null) return ''
  if (Array.isArray(value)) return value.map((entry) => structuredText(entry)).join(', ')
  return isFloat32Value(value) ? formatFloat32(value) : isAscfValue(value) ? value.text : String(value)
}

export function structuredFieldText(field: StructuredField, value: StructuredValue | undefined): string {
  if (field.kind === 'floatList' && Array.isArray(value))
    return value.map((bits) => formatFloat32({ bits: bits as number })).join(' · ')
  if (field.kind === 'tupleList' && Array.isArray(value))
    return value
      .map((entry) =>
        (entry as StructuredValue[]).map((v, i) => structuredFieldText(field.items![i], v)).join(' / '),
      )
      .join(' · ')
  return structuredText(value)
}

export function initialStructuredValue(field: StructuredField): StructuredValue {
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
      return Array.from({ length: field.length ?? 0 }, () => '')
    case 'intList':
    case 'uintList':
    case 'byteList':
    case 'floatList':
      return Array.from({ length: field.length ?? 0 }, () => 0)
    case 'tupleList':
      return Array.from({ length: field.length ?? 0 }, () => field.items!.map(initialStructuredValue))
    case 'float':
      return { bits: 0 }
  }
}

/** Conditional fields occupy no bytes when their controlling value does not match. */
export function structuredFieldEnabled(field: StructuredField, values: StructuredRow['values']): boolean {
  const condition = field.when
  if (!condition) return true
  const value = values[condition.key]
  return 'equals' in condition
    ? value === condition.equals
    : Array.isArray(value) && value.length === condition.length
}

/** A controller edit activates defaults or removes absent fields atomically. */
export function normalizeStructuredDependencies(
  profile: StructuredProfileId,
  values: StructuredRow['values'],
) {
  const result = { ...values }
  for (const field of getStructuredProfile(profile).fields) {
    if (!field.when) continue
    if (!structuredFieldEnabled(field, result)) result[field.key] = null
    else if (result[field.key] == null) result[field.key] = initialStructuredValue(field)
  }
  return result
}

export function createStructuredRow(
  profile: StructuredProfileId,
  keyValues: readonly (number | string)[],
  from?: StructuredRow,
  existing?: readonly StructuredRow[],
): StructuredRow {
  const definition = getStructuredProfile(profile)
  const physicalKeys = definition.keyFields.filter(
    (key) => !definition.fields.find((f) => f.key === key)?.virtual,
  )
  const keys = keyValues.length === definition.keyFields.length ? definition.keyFields : physicalKeys
  if (keyValues.length !== keys.length) throw Error('Invalid record key')
  const values: StructuredRow['values'] = {}
  for (const field of definition.fields)
    values[field.key] = from ? cloneStructuredValue(from.values[field.key]) : initialStructuredValue(field)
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
  keys.forEach((key, index) => {
    const value = keyValues[index]
    const kind = definition.fields.find((field) => field.key === key)?.kind
    if (kind === 'ascf') {
      if (typeof value !== 'string') throw Error('Invalid text record key')
      const previous = from?.values[key]
      const mode = isAscfValue(previous)
        ? previous.mode === 'a' && !latin(value)
          ? 'u'
          : previous.mode
        : latin(value)
          ? 'a'
          : 'u'
      const terminated = isAscfValue(previous) ? previous.terminated : true
      values[key] = { text: value, mode, terminated }
    } else if (kind === 'unicode') {
      if (typeof value !== 'string') throw Error('Invalid text record key')
      values[key] = value
    } else {
      if (!(kind === 'int' ? i32(value) : u32(value))) throw Error('Invalid numeric record key')
      values[key] = value
    }
  })
  if (
    keys.length !== definition.keyFields.length ||
    definition.fields.some((f) => f.virtual && !keys.includes(f.key))
  ) {
    const occurrences = new Map<string, number>()
    for (const [i, row] of (existing ?? []).entries()) virtualValues(definition, row.values, i, occurrences)
    Object.assign(values, virtualValues(definition, values, existing?.length ?? 0, occurrences))
  }
  const normalized = normalizeStructuredDependencies(profile, values)
  return { id: structuredKey(profile, normalized), values: normalized }
}

const i32 = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
const byte = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 255
function unicodeValid(text: unknown, limit: number): text is string {
  return typeof text === 'string' && text.length <= limit && !/[\uD800-\uDFFF]/u.test(text)
}

type CountMode = 'u32' | 'packed' | 'byte' | { from: string } | number
function listCount(field: StructuredField): CountMode {
  return field.length ?? field.count ?? (field.kind === 'intList' ? 'packed' : 'u32')
}
function countSize(mode: CountMode, length: number, fail: () => never): number {
  if (!Number.isInteger(length) || length < 0 || length > MAX_STRUCTURED_LIST) return fail()
  if (typeof mode === 'number') return length === mode ? 0 : fail()
  if (typeof mode === 'object') return 0
  if (mode === 'byte') return length <= 255 ? 1 : fail()
  return mode === 'packed' ? packedCountSize(length) : 4
}
function readCount(input: BinaryReader, mode: CountMode, counts: Record<string, number>): number {
  const count =
    typeof mode === 'number'
      ? mode
      : typeof mode === 'object'
        ? counts[mode.from]
        : mode === 'packed'
          ? input.packedCount(MAX_STRUCTURED_LIST)
          : mode === 'byte'
            ? input.u8()
            : input.u32()
  if (!Number.isInteger(count) || count < 0 || count > MAX_STRUCTURED_LIST) throw Error('Array count')
  return count
}
function writeCount(out: BinaryWriter, mode: CountMode, count: number) {
  if (mode === 'packed') out.packedCount(count)
  else if (mode === 'byte') out.byte(count)
  else if (mode === 'u32') out.u32(count)
}

/** Validate the exact typed value and compute its encoded length. */
export function structuredFieldSize(
  field: StructuredField,
  value: StructuredValue,
  fail: () => never = () => {
    throw Error('Invalid field: ' + field.key)
  },
): number {
  switch (field.kind) {
    case 'uint':
      if (!u32(value)) return fail()
      return 4
    case 'int':
      if (!i32(value)) return fail()
      return 4
    case 'byte':
      if (!byte(value)) return fail()
      return 1
    case 'float':
      if (!isFloat32Value(value)) return fail()
      return 4
    case 'ascf': {
      if (!isAscfValue(value) || !unicodeValid(value.text, MAX_TEXT)) return fail()
      if ((value.mode === 'a' && !latin(value.text)) || (!value.terminated && value.text.endsWith('\0')))
        return fail()
      const n = value.text.length + Number(value.terminated)
      return packedCountSize(n) + n * (value.mode === 'u' ? 2 : 1)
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
    case 'intList':
    case 'uintList':
    case 'floatList':
    case 'byteList':
    case 'unicodeList':
    case 'tupleList': {
      if (!Array.isArray(value)) return fail()
      let size = countSize(listCount(field), value.length, fail)
      for (const entry of value) {
        switch (field.kind) {
          case 'intList':
            if (!i32(entry)) return fail()
            size += 4
            break
          case 'uintList':
          case 'floatList':
            if (!u32(entry)) return fail()
            size += 4
            break
          case 'byteList':
            if (!byte(entry)) return fail()
            size += 1
            break
          case 'unicodeList':
            if (!unicodeValid(entry, MAX_UNICODE_TEXT)) return fail()
            size += 4 + entry.length * 2
            break
          case 'tupleList':
            if (!Array.isArray(entry) || entry.length !== field.items!.length) return fail()
            for (const [i, member] of field.items!.entries())
              size += structuredFieldSize(member, entry[i], fail)
            break
        }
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
    if (!structuredFieldEnabled(field, row.values)) {
      if (row.values[field.key] !== null) fail(field.key)
      continue
    }
    const fieldBytes = structuredFieldSize(field, row.values[field.key], () => fail(field.key))
    if (typeof field.count === 'object') {
      const source = schema.wireFields.find((f) => f.key === (field.count as { from: string }).from)
      const list = source?.countOf ? row.values[source.countOf] : undefined
      const value = row.values[field.key]
      if (!Array.isArray(list) || !Array.isArray(value) || list.length !== value.length) fail(field.key)
    }
    if (!field.virtual) size += fieldBytes
    if (size > MAX_BYTES - 4 - safePackageSize) fail(t('Размер строки', 'Record size'))
  }
  for (const field of schema.wireFields)
    if (field.countOf) {
      const list = row.values[field.countOf]
      if (!Array.isArray(list)) fail(field.key)
      size += structuredFieldSize(field, (list as StructuredValue[]).length, () => fail(field.key))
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
  const fixed = schema.singleRecord ? 1 : (schema.recordCount ?? schema.fixedRows)
  if (fixed !== undefined && rows.length !== fixed)
    throw Error(t('Требуется записей: ', 'Required records: ') + fixed)
  let size = (schema.singleRecord || schema.recordCount !== undefined ? 0 : 4) + safePackageSize
  const hasVirtual = schema.fields.some((f) => f.virtual)
  const occurrences = new Map<string, number>()
  const ids = new Set<string>()
  for (const [index, row] of rows.entries()) {
    size += rowSize(row, schema, t)
    if (
      hasVirtual &&
      Object.entries(virtualValues(schema, row.values, index, occurrences)).some(
        ([key, value]) => row.values[key] !== value,
      )
    )
      throw Error(t('Неверный порядковый ключ: ', 'Invalid occurrence key: ') + row.id)
    if (ids.has(row.id)) throw Error(t('Повтор ключа: ', 'Duplicate key: ') + row.id)
    ids.add(row.id)
    if (size > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  }
  return size
}

function minimumFieldSize(field: StructuredField): number {
  if (field.virtual || field.when) return 0
  switch (field.kind) {
    case 'byte':
    case 'ascf':
      return 1
    case 'bytes':
    case 'rgb':
      return field.length!
    case 'intList':
    case 'uintList':
    case 'floatList':
    case 'byteList':
    case 'unicodeList':
    case 'tupleList': {
      const mode = listCount(field)
      const entry =
        field.kind === 'byteList'
          ? 1
          : field.kind === 'tupleList'
            ? field.items!.reduce((sum, member) => sum + minimumFieldSize(member), 0)
            : 4
      return typeof mode === 'number' ? mode * entry : typeof mode === 'object' ? 0 : mode === 'u32' ? 4 : 1
    }
    default:
      return 4
  }
}

function readValue(
  input: BinaryReader,
  field: StructuredField,
  counts: Record<string, number> = {},
): StructuredValue {
  switch (field.kind) {
    case 'uint':
      return input.u32()
    case 'int':
      return input.i32()
    case 'float':
      return { bits: input.u32() }
    case 'byte':
      return input.u8()
    case 'ascf':
      return input.ascf(true)
    case 'unicode':
      return input.unicode(MAX_UNICODE_TEXT)
    case 'bytes':
    case 'rgb':
      return Array.from({ length: field.length! }, () => input.u8())
    case 'intList':
    case 'uintList':
    case 'floatList':
    case 'byteList':
    case 'unicodeList':
    case 'tupleList': {
      const count = readCount(input, listCount(field), counts)
      const min =
        field.kind === 'byteList'
          ? 1
          : field.kind === 'tupleList'
            ? field.items!.reduce((sum, member) => sum + minimumFieldSize(member), 0)
            : 4
      if (count * min > input.remaining) throw Error('Array length')
      if (field.kind === 'tupleList' && field.tupleLayout === 'columns') {
        const tuples: StructuredValue[][] = Array.from({ length: count }, () => [])
        for (const member of field.items!)
          for (const tuple of tuples) tuple.push(readValue(input, member, counts))
        return tuples
      }
      return Array.from({ length: count }, (): StructuredValue => {
        switch (field.kind) {
          case 'intList':
            return input.i32()
          case 'uintList':
          case 'floatList':
            return input.u32()
          case 'byteList':
            return input.u8()
          case 'unicodeList':
            return input.unicode(MAX_UNICODE_TEXT)
          case 'tupleList':
            return field.items!.map((member) => readValue(input, member, counts))
          default:
            throw Error('Invalid list')
        }
      })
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
  const min = schema.wireFields.reduce((sum, field) => sum + minimumFieldSize(field), 0)
  const occurrences = new Map<string, number>()
  try {
    const input = new BinaryReader(data)
    const count = schema.singleRecord ? 1 : (schema.recordCount ?? input.u32())
    if (
      count > MAX_ROWS ||
      (schema.fixedRows !== undefined && count !== schema.fixedRows) ||
      input.pos + count * min + safePackageSize > data.length
    )
      throw Error('Record count')
    for (let i = 0; i < count; i++) {
      const values: StructuredRow['values'] = {}
      const counts: Record<string, number> = {}
      for (const field of schema.wireFields) {
        if (field.virtual) continue
        if (!structuredFieldEnabled(field, values)) {
          values[field.key] = null
          continue
        }
        const value = readValue(input, field, counts)
        if (field.countOf) {
          if (!u32(value) || value > MAX_STRUCTURED_LIST) throw Error('Invalid external count')
          counts[field.key] = value
        } else values[field.key] = value
      }
      Object.assign(values, virtualValues(schema, values, i, occurrences))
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
    case 'float':
      out.u32((value as Float32Value).bits)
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
    case 'intList':
    case 'uintList':
    case 'floatList':
    case 'byteList':
    case 'unicodeList':
    case 'tupleList': {
      const list = value as StructuredValue[]
      writeCount(out, listCount(field), list.length)
      if (field.kind === 'tupleList' && field.tupleLayout === 'columns') {
        for (const [index, member] of field.items!.entries())
          for (const entry of list) writeValue(out, member, (entry as StructuredValue[])[index])
        break
      }
      for (const entry of list) {
        if (field.kind === 'byteList') out.byte(entry as number)
        else if (field.kind === 'unicodeList') out.unicode(entry as string)
        else if (field.kind === 'tupleList')
          field.items!.forEach((member, index) =>
            writeValue(out, member, (entry as StructuredValue[])[index]),
          )
        else out.u32(entry as number)
      }
      break
    }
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
  if (!schema.singleRecord && schema.recordCount === undefined) out.u32(rows.length)
  for (const row of rows)
    for (const field of schema.wireFields) {
      if (field.virtual || !structuredFieldEnabled(field, row.values)) continue
      writeValue(
        out,
        field,
        field.countOf ? (row.values[field.countOf] as StructuredValue[]).length : row.values[field.key],
      )
    }
  out.writeSafePackage()
  return out.finish()
}
