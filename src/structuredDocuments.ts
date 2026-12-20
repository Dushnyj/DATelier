import { MAX_BYTES, MAX_ROWS, type Format, type Translate } from './model.ts'
import {
  decodeGamekit413WithProfile,
  encodeGamekit413,
  isGamekit413,
  type GamekitCrcProfile,
  type ProgressListener,
} from './gamekit413.ts'
import {
  getStructuredProfile,
  isStructuredProfile,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import {
  readStructuredTable,
  validateStructuredRows,
  writeStructuredTable,
  structuredKey,
  type StructuredRow,
  type StructuredValue,
} from './structuredTable.ts'

export const MAX_STRUCTURED_PROJECT_BYTES = 96 * 1024 * 1024
export const structuredTsvPrefix = '#DATelier\tstructured\t'
export type StructuredDocumentFile = {
  kind: 'structured'
  name: string
  profile: StructuredProfileId
  rows: StructuredRow[]
  format: Format
  container?: 'GamekitData413'
  crcProfile?: GamekitCrcProfile
  original?: Uint8Array
}

function invalid(t: Translate) {
  return Error(t('Некорректная структурированная таблица DATelier.', 'Invalid DATelier structured table.'))
}
function validContainer(container: unknown, crcProfile: unknown) {
  return (
    (container === undefined || container === 'GamekitData413') &&
    (crcProfile === undefined ||
      (container === 'GamekitData413' &&
        (crcProfile === 'GamekitData413' || crcProfile === 'Lineage2Ver413')))
  )
}
export async function parseStructuredDat(
  name: string,
  data: Uint8Array,
  profile: StructuredProfileId,
  t: Translate,
): Promise<StructuredDocumentFile> {
  const base = { name, kind: 'structured' as const, profile, format: 'dat' as const, original: data }
  if (isGamekit413(data)) {
    const { payload, crcProfile } = await decodeGamekit413WithProfile(data)
    return {
      ...base,
      rows: readStructuredTable(payload, profile, t),
      container: 'GamekitData413',
      crcProfile,
    }
  }
  return { ...base, rows: readStructuredTable(data, profile, t) }
}
export function parseStructuredProject(
  name: string,
  object: unknown,
  t: Translate,
): StructuredDocumentFile {
  if (!object || typeof object !== 'object') throw invalid(t)
  const { datelier, profile, rows, container, crcProfile } = object as Record<string, unknown>
  if (
    datelier !== 1 ||
    !isStructuredProfile(profile) ||
    !Array.isArray(rows) ||
    !validContainer(container, crcProfile) ||
    rows.length > MAX_ROWS ||
    rows.some(
      (r) => !r || typeof r !== 'object' || Object.keys(r).some((k) => k !== 'id' && k !== 'values'),
    )
  )
    throw invalid(t)
  validateStructuredRows(rows, profile, t)
  return {
    name,
    kind: 'structured',
    profile,
    rows,
    format: 'json',
    container,
    crcProfile,
  } as StructuredDocumentFile
}
// DATelier TSV uses JSON-encoded cells: scalars remain scalars, arrays and ASCF
// retain their exact representation. Metadata makes the document self-identifying
// even when renamed and preserves the client's original checksum convention.
export function parseStructuredTsv(name: string, text: string, t: Translate): StructuredDocumentFile {
  const lines = text.replace(/(?:\r?\n)+$/, '').split(/\r?\n/)
  const [signature, kind, profile, c, crc, ...extra] = (lines.shift() ?? '').split('\t')
  const container = c === '-' ? undefined : c
  const crcProfile = crc === '-' ? undefined : crc
  if (
    signature !== '#DATelier' ||
    kind !== 'structured' ||
    !isStructuredProfile(profile) ||
    extra.length ||
    c === undefined ||
    crc === undefined ||
    !validContainer(container, crcProfile)
  )
    throw invalid(t)
  const fields = getStructuredProfile(profile).fields.map((f) => f.key)
  if (lines.shift() !== fields.join('\t') || lines.length > MAX_ROWS) throw invalid(t)
  const rows = lines.map((line, i) => {
    try {
      const cells = line.split('\t')
      if (cells.length !== fields.length) throw invalid(t)
      const values = Object.fromEntries(fields.map((f, j) => [f, JSON.parse(cells[j])])) as Record<
        string,
        StructuredValue
      >
      return { id: structuredKey(profile, values), values }
    } catch {
      throw Error(t('Некорректная запись, строка ', 'Invalid record, line ') + (i + 3))
    }
  })
  validateStructuredRows(rows, profile, t)
  return {
    name,
    kind: 'structured',
    profile,
    rows,
    format: 'txt',
    container,
    crcProfile,
  } as StructuredDocumentFile
}
export async function makeStructuredFile(
  doc: StructuredDocumentFile,
  rows: StructuredRow[],
  format: Format,
  t: Translate,
  onProgress?: ProgressListener,
) {
  validateStructuredRows(rows, doc.profile, t)
  let bytes: Uint8Array
  if (format === 'dat') {
    if (doc.original && doc.format === 'dat' && rows === doc.rows) return doc.original
    bytes = writeStructuredTable(rows, doc.profile, t)
    if (bytes.length > MAX_BYTES) throw invalid(t)
    if (doc.container === 'GamekitData413')
      bytes = await encodeGamekit413(
        bytes,
        doc.crcProfile ?? getStructuredProfile(doc.profile).crcProfile,
        onProgress,
      )
  } else {
    let output: string
    if (format === 'json') {
      // Compact records keep even the full 73,049-row SkillName project usable.
      const meta = JSON.stringify({
        datelier: 1,
        profile: doc.profile,
        container: doc.container,
        crcProfile: doc.crcProfile,
      })
      output = meta.slice(0, -1) + ',"rows":[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]}\n'
    } else {
      const fields = getStructuredProfile(doc.profile).fields.map((f) => f.key)
      const lines = [
        structuredTsvPrefix + doc.profile + '\t' + (doc.container ?? '-') + '\t' + (doc.crcProfile ?? '-'),
        fields.join('\t'),
      ]
      for (const row of rows) lines.push(fields.map((key) => JSON.stringify(row.values[key])).join('\t'))
      output = lines.join('\n') + '\n'
    }
    bytes = new TextEncoder().encode(output)
  }
  const cap = format === 'dat' ? MAX_BYTES : MAX_STRUCTURED_PROJECT_BYTES
  if (bytes.length > cap)
    throw Error(t('Размер экспортируемого файла превышает лимит.', 'Export exceeds the file size limit.'))
  return bytes
}
