import { MAX_BYTES, MAX_ROWS, u32, type Format, type Translate } from './model.ts'
import { readPlain } from './plain.ts'
import { originalProfileForBytes } from './catalog.ts'
import { filename, makeFile, parseFile, systemTsvPrefix, type DocumentFile } from './files.ts'
import { type GamekitCrcProfile, type ProgressListener } from './gamekit413.ts'
import {
  detectDatContainer,
  decodeDatContainer,
  encodeDatContainer,
  unsupportedDatHeader,
  validContainer,
  type DatContainer,
} from './datContainer.ts'
import {
  DEFAULT_DAT_CONTAINER,
  SCRYDE_DAT_CONTAINER,
  resolveDatExport,
  type DatExportOptions,
} from './datExport.ts'
export { DEFAULT_DAT_CONTAINER, SCRYDE_DAT_CONTAINER, type DatExportOptions } from './datExport.ts'
import {
  getStructuredProfile,
  isStructuredProfile,
  structuredProfiles,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import { createStructuredRow, readStructuredTable, type StructuredRow } from './structuredTable.ts'
import {
  MAX_STRUCTURED_PROJECT_BYTES,
  makeStructuredFile,
  parseStructuredDat,
  parseStructuredProject,
  parseStructuredTsv,
  structuredTsvPrefix,
  type StructuredDocumentFile,
} from './structuredDocuments.ts'
export type { StructuredDocumentFile } from './structuredDocuments.ts'
import { readTextTable, writeTextTable, validateTextRows, type TextRow } from './textTable.ts'
import {
  getTextProfile,
  isTextProfile,
  profileForFilename,
  profileIds,
  textProfiles,
  type ProfileId,
  type TextProfileId,
} from './profiles.ts'

export type TextDocumentFile = {
  kind: 'text'
  name: string
  /** Filename used when decoding the original binary, including protocol 121. */
  sourceFilename?: string
  profile: TextProfileId
  rows: TextRow[]
  format: Format
  container?: DatContainer
  crcProfile?: GamekitCrcProfile
  original?: Uint8Array
}
export type EditableDocument = DocumentFile | TextDocumentFile | StructuredDocumentFile
export function isTextDocument(doc: EditableDocument): doc is TextDocumentFile {
  return 'kind' in doc && doc.kind === 'text'
}
export function isStructuredDocument(doc: EditableDocument): doc is StructuredDocumentFile {
  return 'kind' in doc && doc.kind === 'structured'
}
export function documentProfile(doc: EditableDocument): ProfileId {
  return isTextDocument(doc) || isStructuredDocument(doc) ? doc.profile : 'systemmsg'
}
export function compatible(a: EditableDocument, b: EditableDocument) {
  if (isStructuredDocument(a)) return isStructuredDocument(b) && a.profile === b.profile
  if (isTextDocument(a)) return isTextDocument(b) && a.profile === b.profile
  return !isTextDocument(b) && !isStructuredDocument(b) && a.layout === b.layout
}
export function createDocument(name: string, profile: ProfileId): EditableDocument {
  const base = { name: filename(name, 'dat'), format: 'dat' as const, container: DEFAULT_DAT_CONTAINER }
  if (isStructuredProfile(profile)) {
    const schema = getStructuredProfile(profile)
    const rows: StructuredRow[] = []
    const count = schema.singleRecord ? 1 : (schema.recordCount ?? schema.fixedRows ?? 0)
    for (let i = 0; i < count; i++) rows.push(createStructuredRow(profile, [], undefined, rows))
    return {
      ...base,
      kind: 'structured',
      profile,
      rows,
    }
  }
  return profile === 'systemmsg'
    ? { ...base, layout: 'Interlude', rows: [] }
    : { ...base, kind: 'text', profile, rows: [] }
}

/** Use the verified Scryde checksum convention for a new file when there is
 * no actual Gamekit input whose checksum convention can be retained. */
function scrydeCrcProfile(profile: ProfileId): GamekitCrcProfile {
  if (isStructuredProfile(profile)) return getStructuredProfile(profile).crcProfile
  if (isTextProfile(profile)) return getTextProfile(profile).crcProfile
  return SCRYDE_DAT_CONTAINER
}

export function createScrydeDocument(name: string, profile: ProfileId): EditableDocument {
  return {
    ...createDocument(name, profile),
    container: SCRYDE_DAT_CONTAINER,
    crcProfile: scrydeCrcProfile(profile),
  }
}
export const sameText = (a: TextRow, b?: TextRow) =>
  a === b ||
  (!!b && a.id === b.id && a.text === b.text && a.mode === b.mode && a.terminated === b.terminated)

export function recordCount(n: number, t: Translate) {
  const singular = n % 10 === 1 && n % 100 !== 11
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
  return n + ' ' + t(singular ? 'запись' : few ? 'записи' : 'записей', n === 1 ? 'record' : 'records')
}

const utf8 = new TextEncoder()
function tooLarge(t: Translate) {
  return Error(t('Нужен непустой файл до 32 МБ.', 'Choose a non-empty file up to 32 MB.'))
}
function readText(data: Uint8Array, t: Translate) {
  try {
    return new TextDecoder(data[0] === 255 && data[1] === 254 ? 'utf-16le' : 'utf-8', {
      fatal: true,
    }).decode(data)
  } catch {
    throw Error(t('Нужна кодировка UTF-8 или UTF-16 LE с BOM.', 'Expected UTF-8 or UTF-16 LE with BOM.'))
  }
}
function projectError(t: Translate) {
  return Error(
    t('Некорректный проект текстовой таблицы DATelier v1.', 'Invalid DATelier v1 text table project.'),
  )
}
function parseTextProject(name: string, data: unknown, t: Translate): TextDocumentFile {
  if (!data || typeof data !== 'object') throw projectError(t)
  const object = data as Record<string, unknown>
  const { datelier, profile, rows, container, crcProfile } = object
  if (
    datelier !== 1 ||
    !isTextProfile(profile) ||
    !Array.isArray(rows) ||
    !validContainer(container, crcProfile) ||
    rows.some(
      (r) =>
        !r ||
        typeof r !== 'object' ||
        Object.keys(r).some((k) => !['id', 'text', 'mode', 'terminated'].includes(k)),
    )
  )
    throw projectError(t)
  validateTextRows(rows, t)
  return { kind: 'text', name, profile, rows, format: 'json', container, crcProfile } as TextDocumentFile
}
// TSV uses the explicit ASCF a,/u, prefix, escaped control characters, and an optional final \0.
// Escape backslashes too so literal "\0" and terminal presence never collapse into each other.
function escapeCell(text: string) {
  return text.replace(/[\\\r\n\t]/g, (c) => ({ '\\': '\\\\', '\r': '\\r', '\n': '\\n', '\t': '\\t' })[c]!)
}
function readCell(value: string) {
  const prefix = value.slice(0, 2)
  if (prefix !== 'a,' && prefix !== 'u,') throw Error('ASCF')
  let text = '',
    terminated = false
  for (let i = 2; i < value.length; i++) {
    if (value[i] !== '\\') {
      text += value[i]
      continue
    }
    const c = value[++i]
    if (c === '0' && i === value.length - 1) terminated = true
    else if (c === '\\') text += '\\'
    else if (c === 'r') text += '\r'
    else if (c === 'n') text += '\n'
    else if (c === 't') text += '\t'
    else throw Error('ASCF escape')
  }
  return { text, mode: prefix[0] as TextRow['mode'], terminated }
}
const textTsvPrefix = '#DATelier\ttext\t'
function parseTextTsv(
  name: string,
  data: Uint8Array,
  profile: TextProfileId | undefined,
  t: Translate,
): TextDocumentFile {
  const lines = readText(data, t)
    .replace(/(?:\r?\n)+$/, '')
    .split(/\r?\n/)
  const hasMetadata = lines[0]?.startsWith(textTsvPrefix)
  let container: DatContainer | undefined = DEFAULT_DAT_CONTAINER
  let crcProfile: GamekitCrcProfile | undefined
  if (hasMetadata) {
    const [signature, kind, candidate, physical, crc, ...extra] = (lines.shift() ?? '').split('\t')
    const parsedContainer = physical === '-' ? undefined : physical
    const parsedCrc = crc === '-' ? undefined : crc
    if (
      signature !== '#DATelier' ||
      kind !== 'text' ||
      !isTextProfile(candidate) ||
      physical === undefined ||
      crc === undefined ||
      !validContainer(parsedContainer, parsedCrc) ||
      extra.length
    )
      throw projectError(t)
    profile = candidate
    container = parsedContainer as DatContainer | undefined
    crcProfile = parsedCrc as GamekitCrcProfile | undefined
  }
  if (!profile) throw projectError(t)
  const definition = getTextProfile(profile)
  if (lines.shift() !== 'id\t' + definition.field || lines.length > MAX_ROWS)
    throw Error(t('Ожидается заголовок таблицы: ', 'Expected table header: ') + 'id · ' + definition.field)
  const rows = lines.map((line, i) => {
    try {
      const cells = line.split('\t')
      if (cells.length !== 2 || !/^\d+$/.test(cells[0]) || !u32(Number(cells[0]))) throw Error('ID')
      return { id: Number(cells[0]), ...readCell(cells[1]) }
    } catch {
      throw Error(t('Некорректная запись, строка ', 'Invalid record, line ') + (i + (hasMetadata ? 3 : 2)))
    }
  })
  validateTextRows(rows, t)
  return {
    kind: 'text',
    profile,
    name,
    rows,
    format: 'txt',
    container,
    crcProfile,
  }
}
export class ProfileRequiredError extends Error {
  readonly candidates: ProfileId[]
  constructor(candidates: ProfileId[], t: Translate) {
    super(t('Выберите тип таблицы.', 'Choose the table type.'))
    this.candidates = candidates
  }
}
async function parseTextDat(
  name: string,
  data: Uint8Array,
  profile: TextProfileId,
  t: Translate,
): Promise<TextDocumentFile> {
  if (detectDatContainer(data)) {
    const { payload, container, crcProfile } = await decodeDatContainer(data, name)
    return {
      kind: 'text',
      name,
      sourceFilename: name,
      profile,
      rows: readTextTable(payload, t),
      format: 'dat',
      container,
      crcProfile,
      original: data,
    }
  }
  return {
    kind: 'text',
    name,
    sourceFilename: name,
    profile,
    rows: readTextTable(data, t),
    format: 'dat',
    original: data,
  }
}
/** Resolve an unlabelled binary by validating complete record structures.
 * Some profiles share the exact same wire format; there is no reliable way to
 * infer their semantic identity from edited bytes alone. Never guess there. */
function detectBinaryDocument(
  name: string,
  data: Uint8Array,
  payload: Uint8Array,
  t: Translate,
  container?: DatContainer,
  crcProfile?: GamekitCrcProfile,
): EditableDocument {
  const base = { name, sourceFilename: name, format: 'dat' as const, original: data, container, crcProfile }
  const candidates: ProfileId[] = []
  let unique: EditableDocument | undefined
  const add = (profile: ProfileId, document: EditableDocument) => {
    candidates.push(profile)
    unique = candidates.length === 1 ? document : undefined
  }
  let system: ReturnType<typeof readPlain> | undefined
  try {
    system = readPlain(payload, t, container === 'GamekitData413' ? 'Interlude' : undefined)
  } catch {
    // Not a SystemMsg table.
  }
  if (system) {
    if (!system.rows.length) throw new ProfileRequiredError(countedProfiles, t)
    add('systemmsg', { ...base, ...system })
  }
  let text: TextRow[] | undefined
  try {
    text = readTextTable(payload, t)
  } catch {
    // Not an ID/ASCF table.
  }
  if (text) {
    for (const profile of Object.keys(textProfiles) as TextProfileId[])
      add(profile, { ...base, kind: 'text', profile, rows: text })
  }
  for (const profile of Object.keys(structuredProfiles) as StructuredProfileId[]) {
    try {
      add(profile, { ...base, kind: 'structured', profile, rows: readStructuredTable(payload, profile, t) })
    } catch {
      // A candidate must consume and validate the entire payload.
    }
  }
  if (unique) return unique
  if (candidates.length) throw new ProfileRequiredError(candidates, t)
  throw Error(
    t(
      'Файл не соответствует ни одной поддерживаемой структуре DAT.',
      'The file does not match any supported DAT table structure.',
    ),
  )
}
// An empty counted DAT cannot be a singleton document such as EULA.
const countedProfiles = profileIds.filter(
  (id) =>
    !isStructuredProfile(id) ||
    (!getStructuredProfile(id).singleRecord &&
      getStructuredProfile(id).recordCount === undefined &&
      getStructuredProfile(id).fixedRows === undefined),
)
export async function parseDocument(
  name: string,
  data: Uint8Array,
  t: Translate,
  context?: ProfileId,
): Promise<EditableDocument> {
  if (!data.length) throw tooLarge(t)
  if (data.length > MAX_STRUCTURED_PROJECT_BYTES)
    throw Error(t('Файл превышает лимит 96 МБ.', 'File exceeds the 96 MB limit.'))
  const unsupported = unsupportedDatHeader(data)
  if (unsupported)
    throw Error(t('Неподдерживаемый контейнер DAT: ', 'Unsupported DAT container: ') + unsupported)
  const utf16 = data[0] === 255 && data[1] === 254
  const start = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(data.slice(0, 128)).trimStart()
  // Projects carry their schema explicitly, independently of the download filename.
  if (start.startsWith('{') && !start.includes('\x00')) {
    let object: unknown
    try {
      object = JSON.parse(readText(data, t))
    } catch {
      throw projectError(t)
    }
    if (object && typeof object === 'object' && 'profile' in object) {
      if (isStructuredProfile(object.profile)) return parseStructuredProject(name, object, t)
      if (data.length > MAX_BYTES) throw tooLarge(t)
      return parseTextProject(name, object, t)
    }
    if (data.length > MAX_BYTES) throw tooLarge(t)
    return parseFile(name, data, t)
  }
  if (start.startsWith(structuredTsvPrefix)) return parseStructuredTsv(name, readText(data, t), t)
  if (data.length > MAX_BYTES) throw tooLarge(t)
  if (start.startsWith(textTsvPrefix)) return parseTextTsv(name, data, undefined, t)
  if (start.startsWith(systemTsvPrefix)) return parseFile(name, data, t)
  const inferred = profileForFilename(name)
  const profile = inferred ?? context
  const encrypted = detectDatContainer(data)
  // Prefer an actual table header over a filename extension. DAT files may
  // have been renamed to anything; an encrypted header always takes priority.
  const table = !encrypted && start.startsWith('id\t')
  if (isStructuredProfile(profile)) {
    if (table)
      throw Error(t('Ожидается структурированный TSV DATelier.', 'Expected DATelier structured TSV.'))
    return parseStructuredDat(name, data, profile, t)
  }
  if (isTextProfile(profile))
    return table ? parseTextTsv(name, data, profile, t) : parseTextDat(name, data, profile, t)
  if (profile === 'systemmsg') {
    if (encrypted || table) return parseFile(name, data, t)
    return { name, sourceFilename: name, format: 'dat', ...readPlain(data, t), original: data }
  }
  // Decrypt only once when probing a renamed encrypted file. The original
  // physical name and envelope are kept; schema detection never renames it.
  if (encrypted) {
    const { payload, container, crcProfile } = await decodeDatContainer(data, name)
    return detectBinaryDocument(name, data, payload, t, container, crcProfile)
  }
  if (!table) return detectBinaryDocument(name, data, data, t)
  try {
    return await parseFile(name, data, t)
  } catch (originalError) {
    const candidates = Object.values(textProfiles).filter(
      (p) =>
        start.startsWith('id\t' + p.field + '\n') ||
        start.startsWith('id\t' + p.field + '\r\n') ||
        start === 'id\t' + p.field,
    )
    if (!candidates.length) throw originalError
    const parsed = parseTextTsv(name, data, candidates[0].id, t)
    if (candidates.length === 1) return parsed
    throw new ProfileRequiredError(
      candidates.map((p) => p.id),
      t,
    )
  }
}

function validateScrydeLayout(doc: EditableDocument, t: Translate) {
  if (!isTextDocument(doc) && !isStructuredDocument(doc) && doc.layout !== 'Interlude')
    throw Error(
      t(
        'Нужна структура SystemMsg для Scryde High Five.',
        'Expected the Scryde High Five SystemMsg layout.',
      ),
    )
}

/** Active web profile. Container support in the codec is independent of the
 * table schemas validated for this client. Decoded projects can be migrated;
 * encrypted inputs from a different physical container cannot. */
export async function readDocument(file: File, t: Translate, context?: ProfileId) {
  if (file.size > MAX_STRUCTURED_PROJECT_BYTES)
    throw Error(t('Файл превышает лимит 96 МБ.', 'File exceeds the 96 MB limit.'))
  const data = new Uint8Array(await file.arrayBuffer())
  const header = detectDatContainer(data) ?? unsupportedDatHeader(data)
  if (header && header !== SCRYDE_DAT_CONTAINER)
    throw Error(
      t(
        `Контейнер ${header} не поддерживается для Scryde High Five. Нужен ${SCRYDE_DAT_CONTAINER}.`,
        `Container ${header} is not supported for Scryde High Five. Expected ${SCRYDE_DAT_CONTAINER}.`,
      ),
    )

  // Exact matches to a built-in original can disambiguate renamed files even
  // if several schemas have the same records. This uses only the bundled hash
  // index, never a request for client bytes or a remote upload.
  const fingerprint =
    !context && header === SCRYDE_DAT_CONTAINER && !profileForFilename(file.name)
      ? await originalProfileForBytes(data)
      : undefined
  const doc = await parseDocument(file.name, data, t, context ?? fingerprint)
  validateScrydeLayout(doc, t)
  // Keep the actual physical metadata (and original bytes) for a plain or
  // encrypted DAT. Decoded projects have no physical DAT envelope to preserve.
  if (doc.format === 'dat') return doc
  return {
    ...doc,
    container: SCRYDE_DAT_CONTAINER,
    crcProfile:
      (doc.container === SCRYDE_DAT_CONTAINER ? doc.crcProfile : undefined) ??
      scrydeCrcProfile(documentProfile(doc)),
  }
}
export async function makeTextFile(
  doc: TextDocumentFile,
  rows: TextRow[],
  format: Format,
  t: Translate,
  onProgress?: ProgressListener,
  options?: DatExportOptions,
) {
  validateTextRows(rows, t)
  if (!validContainer(doc.container, doc.crcProfile)) throw projectError(t)
  let bytes: Uint8Array
  if (format === 'json') {
    bytes = utf8.encode(
      JSON.stringify(
        { datelier: 1, profile: doc.profile, container: doc.container, crcProfile: doc.crcProfile, rows },
        null,
        2,
      ) + '\n',
    )
  } else if (format === 'txt') {
    bytes = utf8.encode(
      [
        textTsvPrefix + doc.profile + '\t' + (doc.container ?? '-') + '\t' + (doc.crcProfile ?? '-'),
        'id\t' + getTextProfile(doc.profile).field,
        ...rows.map((r) => r.id + '\t' + r.mode + ',' + escapeCell(r.text) + (r.terminated ? '\\0' : '')),
      ].join('\n') + '\n',
    )
  } else {
    const target = resolveDatExport(doc, options)
    if (doc.original && doc.format === 'dat' && rows === doc.rows && target.preservesOriginal) {
      bytes = doc.original
    } else {
      bytes = writeTextTable(rows, t)
      if (bytes.length > MAX_BYTES) throw tooLarge(t)
      if (target.container)
        bytes = await encodeDatContainer(
          bytes,
          target.container,
          target.crcProfile,
          onProgress,
          target.filename,
        )
    }
  }
  if (bytes.length > MAX_BYTES) throw tooLarge(t)
  return bytes
}

// The common export entry point keeps the per-schema codecs strongly typed.
export type ExportSource =
  | { kind: 'systemmsg'; doc: DocumentFile; rows: DocumentFile['rows'] }
  | { kind: 'text'; doc: TextDocumentFile; rows: TextRow[] }
  | { kind: 'structured'; doc: StructuredDocumentFile; rows: StructuredRow[] }
export const makeDocument = (
  source: ExportSource,
  format: Format,
  t: Translate,
  onProgress?: ProgressListener,
  options?: DatExportOptions,
) =>
  source.kind === 'structured'
    ? makeStructuredFile(source.doc, source.rows, format, t, onProgress, options)
    : source.kind === 'text'
      ? makeTextFile(source.doc, source.rows, format, t, onProgress, options)
      : makeFile(source.doc, source.rows, format, t, onProgress, options)

/** Encrypted DAT output in the active profile is always GamekitData413;
 * unencrypted output requires an explicit request. */
export async function makeScrydeDocument(
  source: ExportSource,
  format: Format,
  t: Translate,
  onProgress?: ProgressListener,
  options?: { filename: string; plain?: boolean },
) {
  const { doc } = source
  validateScrydeLayout(doc, t)
  const plain = options?.plain === true
  return makeDocument(
    source,
    format,
    t,
    onProgress,
    format === 'dat'
      ? {
          filename: options?.filename ?? (doc.format === 'dat' ? doc.name : filename(doc.name, 'dat')),
          container: plain ? undefined : SCRYDE_DAT_CONTAINER,
          crcProfile: plain
            ? undefined
            : ((doc.container === SCRYDE_DAT_CONTAINER ? doc.crcProfile : undefined) ??
              scrydeCrcProfile(documentProfile(doc))),
        }
      : undefined,
  )
}
