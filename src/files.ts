import {
  bgraOrder,
  blank,
  fields,
  modeKey,
  MAX_BYTES,
  MAX_ROWS,
  strings,
  validate,
  isFlame,
  type Format,
  type Layout,
  type Row,
  type StringKey,
  type Translate,
} from './model.ts'
import { readPlain, writePlain } from './plain.ts'
import { type GamekitCrcProfile, type ProgressListener } from './gamekit413.ts'
import {
  detectDatContainer,
  decodeDatContainer,
  encodeDatContainer,
  unsupportedDatHeader,
  validContainer,
  type DatContainer,
} from './datContainer.ts'
import { resolveDatExport, type DatExportOptions } from './datExport.ts'

const header =
  'id\tUNK_0\tmessage\tgroup\trgba[0]\trgba[1]\trgba[2]\trgba[3]\titem_sound\tsys_msg_ref\tUNK_1[0]\tUNK_1[1]\tUNK_1[2]\tUNK_1[3]\tUNK_1[4]\tsub_msg\ttype'
export const systemTsvPrefix = '#DATelier\tsystemmsg\t'
const utf8 = new TextEncoder()
type TableFormat = {
  encoding: 'utf8' | 'utf8bom' | 'utf16'
  eol: string
  last: string
  raw: Map<number, string[]>
}
export type DocumentFile = {
  name: string
  /** Filename used when decoding the original binary, including protocol 121. */
  sourceFilename?: string
  layout: Layout
  rows: Row[]
  format: Format
  container?: DatContainer
  crcProfile?: GamekitCrcProfile
  table?: TableFormat
  original?: Uint8Array
}
export function filename(name: string, format: Format) {
  return name.replace(/\.[^.]+$/, '') + '.' + format
}
function parseField(row: Row, key: StringKey, value: string) {
  const prefix = value.slice(0, 2)
  if (prefix !== 'u,' && prefix !== 'a,') throw Error('ASCF')
  row[modeKey(key)] = prefix === 'a,' ? 'a' : 'u'
  row[key] = value.slice(2).replace(/\\0$/, '')
}
function parseLine(fields: string[]) {
  if (fields.length !== 17) throw Error('columns')
  const num = (i: number, hex = false) => {
    if (!(hex ? /^[0-9a-f]{1,2}$/i : /^\d+$/).test(fields[i])) throw Error('number')
    return parseInt(fields[i], hex ? 16 : 10)
  }
  const r = blank(num(0))
  r.unk0 = num(1)
  parseField(r, 'message', fields[2])
  r.group = num(3)
  bgraOrder.forEach((key, index) => {
    r[key] = num(4 + index, true)
  })
  parseField(r, 'itemSound', fields[8])
  parseField(r, 'sysMsgRef', fields[9])
  r.position = num(10)
  r.unk11 = num(11)
  r.duration = num(12)
  r.speed = num(13)
  r.head = num(14)
  parseField(r, 'subMessage', fields[15])
  parseField(r, 'type', fields[16])
  return r
}
function readTable(text: string, encoding: TableFormat['encoding'], t: Translate) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const last = text.match(/(?:\r?\n)+$/)?.[0] ?? ''
  const lines = text.slice(0, text.length - last.length).split(/\r?\n/)
  const hasMetadata = lines[0]?.startsWith(systemTsvPrefix)
  let container: DatContainer | undefined
  let crcProfile: GamekitCrcProfile | undefined
  if (hasMetadata) {
    const [signature, kind, layout, physical, crc, ...extra] = (lines.shift() ?? '').split('\t')
    const parsedContainer = physical === '-' ? undefined : physical
    const parsedCrc = crc === '-' ? undefined : crc
    if (
      signature !== '#DATelier' ||
      kind !== 'systemmsg' ||
      layout !== 'Interlude' ||
      physical === undefined ||
      crc === undefined ||
      extra.length ||
      !validContainer(parsedContainer, parsedCrc)
    )
      throw Error(t('Некорректные данные контейнера SystemMsg.', 'Invalid SystemMsg container metadata.'))
    container = parsedContainer as DatContainer | undefined
    crcProfile = parsedCrc as GamekitCrcProfile | undefined
  }
  const columns = lines.shift()
  if (columns !== header || lines.length > MAX_ROWS)
    throw Error(
      t(
        'Ожидается заголовок таблицы SystemMsg с 17 столбцами.',
        'Expected the 17-column SystemMsg table header.',
      ),
    )
  const raw = new Map<number, string[]>()
  const rows = lines.map((l, i) => {
    const cells = l.split('\t')
    try {
      const row = parseLine(cells)
      raw.set(row.id, cells)
      return row
    } catch {
      throw Error(
        t('Некорректная запись SystemMsg, строка ', 'Invalid SystemMsg record, line ') +
          (i + (hasMetadata ? 3 : 2)),
      )
    }
  })
  validate(rows, 'Interlude', t)
  return { rows, container, crcProfile, table: { encoding, eol, last, raw } }
}
function recordCells(r: Row) {
  const field = (k: StringKey) => r[modeKey(k)] + ',' + r[k] + (r[k] ? '\\0' : '')
  const hex = (v: number) => v.toString(16).toUpperCase()
  return [
    String(r.id),
    String(r.unk0),
    field('message'),
    String(r.group),
    ...bgraOrder.map((key) => hex(r[key])),
    field('itemSound'),
    field('sysMsgRef'),
    String(r.position),
    String(r.unk11),
    String(r.duration),
    String(r.speed),
    String(r.head),
    field('subMessage'),
    field('type'),
  ]
}
function writeTable(doc: DocumentFile, rows: Row[], t: Translate) {
  if (isFlame(doc.layout))
    throw Error(t('Для этого профиля нужен DAT или JSON.', 'Use DAT or JSON for this layout.'))
  const table = doc.table
  const lines = rows.map((r) => {
    if (strings.some((k) => /[\r\n\t]/.test(r[k])))
      throw Error(
        '#' +
          r.id +
          ': ' +
          t(
            'В полях TXT нельзя использовать перенос строки или табуляцию.',
            'TXT fields cannot include line breaks or tabs.',
          ),
      )
    const prev = table?.raw.get(r.id)
    const fresh = recordCells(r)
    if (prev) {
      const before = recordCells(parseLine(prev))
      return fresh.map((v, i) => (before[i] === v ? prev[i] : v)).join('\t')
    }
    return fresh.join('\t')
  })
  const text =
    [
      ...(doc.container
        ? [systemTsvPrefix + 'Interlude\t' + doc.container + '\t' + (doc.crcProfile ?? '-')]
        : []),
      header,
      ...lines,
    ].join(table?.eol ?? '\n') + (table?.last ?? '\n')
  if (table?.encoding === 'utf16') {
    const out = new Uint8Array(2 + text.length * 2),
      view = new DataView(out.buffer)
    view.setUint16(0, 0xfeff, true)
    for (let i = 0; i < text.length; i++) view.setUint16(i * 2 + 2, text.charCodeAt(i), true)
    return out
  }
  return utf8.encode((table?.encoding === 'utf8bom' ? '\ufeff' : '') + text)
}
function readProject(text: string, t: Translate) {
  const error = () =>
    Error(
      t(
        'Неизвестный формат проекта. Нужен JSON DATelier версии 1.',
        'Unknown project format. Use a DATelier v1 JSON project.',
      ),
    )
  let content
  try {
    content = JSON.parse(text)
  } catch {
    throw error()
  }
  if (
    content?.datelier !== 1 ||
    !['Interlude', 'TheSourceOfFlame'].includes(content.layout) ||
    (content.container === 'GamekitData413' && content.layout !== 'Interlude') ||
    !validContainer(content.container, content.crcProfile) ||
    !Array.isArray(content.rows)
  )
    throw error()
  if (
    content.rows.length > MAX_ROWS ||
    content.rows.some((r: Row) => !r || Object.keys(r).some((k) => !fields.includes(k as keyof Row)))
  )
    throw error()
  const {
    rows,
    layout,
    container,
    crcProfile,
  }: Pick<DocumentFile, 'rows' | 'layout' | 'container' | 'crcProfile'> = content
  validate(rows, layout, t)
  return { rows, layout, container, crcProfile }
}

export async function parseFile(name: string, data: Uint8Array, t: Translate): Promise<DocumentFile> {
  if (data.length > MAX_BYTES || !data.length)
    throw Error(t('Нужен непустой файл до 32 МБ.', 'Choose a non-empty file up to 32 MB.'))
  const unsupported = unsupportedDatHeader(data)
  if (unsupported)
    throw Error(t('Неподдерживаемый контейнер DAT: ', 'Unsupported DAT container: ') + unsupported)
  if (detectDatContainer(data)) {
    const { payload, container, crcProfile } = await decodeDatContainer(data, name)
    let records
    try {
      records = readPlain(payload, t, container === 'GamekitData413' ? 'Interlude' : undefined)
    } catch (e) {
      throw Error(container + ': ' + (e as Error).message)
    }
    return { name, sourceFilename: name, format: 'dat', container, crcProfile, ...records, original: data }
  }
  const utf16 = data[0] === 255 && data[1] === 254
  const encoding = utf16
    ? 'utf16'
    : data[0] === 239 && data[1] === 187 && data[2] === 191
      ? 'utf8bom'
      : 'utf8'
  const start = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(data.slice(0, 128)).trimStart()
  if (
    start.startsWith('id\t') ||
    start.startsWith(systemTsvPrefix) ||
    (start.startsWith('{') && !start.includes('\x00')) ||
    /\.(txt|tsv|json)$/i.test(name)
  ) {
    let text
    try {
      text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8', { fatal: true }).decode(data)
    } catch {
      throw Error(t('Нужна кодировка UTF-8 или UTF-16 LE с BOM.', 'Expected UTF-8 or UTF-16 LE with BOM.'))
    }
    if (start.startsWith('{')) return { name, format: 'json', ...readProject(text, t) }
    return { name, format: 'txt', layout: 'Interlude', ...readTable(text, encoding, t) }
  }
  return { name, sourceFilename: name, format: 'dat', ...readPlain(data, t), original: data }
}

export async function makeFile(
  doc: DocumentFile,
  rows: Row[],
  format: Format,
  t: Translate,
  onProgress?: ProgressListener,
  options?: DatExportOptions,
) {
  validate(rows, doc.layout, t)
  if (!validContainer(doc.container, doc.crcProfile)) throw Error('Invalid DAT container metadata.')
  const target = format === 'dat' ? resolveDatExport(doc, options) : undefined
  if ((target ? target.container : doc.container) === 'GamekitData413' && doc.layout !== 'Interlude')
    throw Error(
      t(
        'GamekitData413: нужна структура SystemMsg High Five (Scryde).',
        'GamekitData413: expected the High Five (Scryde) SystemMsg layout.',
      ),
    )
  const tooLarge = () =>
    Error(
      t('Файл больше 32 МБ. Уменьшите размер данных.', 'File exceeds 32 MB. Reduce the size of the data.'),
    )
  let bytes: Uint8Array
  if (format === 'txt') bytes = writeTable(doc, rows, t)
  else if (format === 'json')
    bytes = utf8.encode(
      JSON.stringify(
        { datelier: 1, layout: doc.layout, container: doc.container, crcProfile: doc.crcProfile, rows },
        null,
        2,
      ) + '\n',
    )
  else if (target) {
    if (doc.original && rows === doc.rows && doc.format === 'dat' && target.preservesOriginal) {
      bytes = doc.original
    } else {
      bytes = writePlain(rows, doc.layout)
      if (bytes.length > MAX_BYTES) throw tooLarge()
      if (target.container)
        bytes = await encodeDatContainer(
          bytes,
          target.container,
          target.crcProfile,
          onProgress,
          target.filename,
        )
    }
  } else throw Error('Unsupported export format.')
  if (bytes.length > MAX_BYTES) throw tooLarge()
  return bytes
}

export async function readLocal(file: File, t: Translate) {
  if (file.size > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  return parseFile(file.name, new Uint8Array(await file.arrayBuffer()), t)
}
