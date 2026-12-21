// sysstring, npcstring, classinfo and instantzonedata use the same High Five
// counted UINT/ASCF record structure, independently of the DAT container.
import { BinaryReader, BinaryWriter, packedCountSize, safePackageSize, type AscfValue } from './binary.ts'
import { latin, MAX_BYTES, MAX_ROWS, MAX_TEXT, u32, type Mode, type Translate } from './model.ts'

export type TextRow = { id: number } & AscfValue

export function blankTextRow(id: number, mode: Mode = 'u'): TextRow {
  return { id, text: '', mode, terminated: false }
}

export function patchText(row: TextRow, text: string): Partial<TextRow> {
  const patch: Partial<TextRow> = { text }
  if (row.mode === 'a' && !latin(text)) patch.mode = 'u'
  if (!row.text && text && !row.terminated) patch.terminated = true
  return patch
}

export function validateTextRows(rows: readonly TextRow[], t: Translate): void {
  if (!Array.isArray(rows) || rows.length > MAX_ROWS)
    throw Error(t('Допустимо до 100 000 строк.', 'Up to 100,000 rows allowed.'))
  const ids = new Set<number>()
  let bytes = 4 + safePackageSize
  for (const [index, row] of rows.entries()) {
    const fail = (field: string): never => {
      throw Error(t(`Строка ${index + 1}: неверное поле ${field}.`, `Row ${index + 1}: invalid ${field}.`))
    }
    if (!row || typeof row !== 'object' || !u32(row.id) || ids.has(row.id)) fail('ID')
    ids.add(row.id)
    if (
      typeof row.text !== 'string' ||
      row.text.length > MAX_TEXT ||
      row.text.includes('\0') ||
      /[\uD800-\uDFFF]/u.test(row.text)
    )
      fail(t('Текст', 'text'))
    if ((row.mode !== 'a' && row.mode !== 'u') || (row.mode === 'a' && !latin(row.text)))
      fail(t('Кодировка ASCF', 'ASCF encoding'))
    if (typeof row.terminated !== 'boolean') fail(t('Нулевой терминатор', 'null terminator'))
    const size = row.text.length + Number(row.terminated)
    bytes += 4 + packedCountSize(size) + size * (row.mode === 'u' ? 2 : 1)
    if (bytes > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  }
}

export function readTextTable(data: Uint8Array, t: Translate): TextRow[] {
  if (data.length > MAX_BYTES) throw Error(t('Размер файла превышает 32 МБ.', 'File exceeds 32 MB.'))
  const rows: TextRow[] = []
  try {
    const input = new BinaryReader(data)
    const count = input.u32()
    // At least 4 bytes for the ID and 1 length byte for each record, plus the trailer.
    if (count > MAX_ROWS || 4 + count * 5 + safePackageSize > data.length) throw Error('Size')
    for (let i = 0; i < count; i++) rows.push({ id: input.u32(), ...input.ascf(true) })
    input.expectSafePackage()
  } catch {
    throw Error(
      t('Файл не соответствует структуре UINT/ASCF.', 'File does not match the UINT/ASCF structure.'),
    )
  }
  validateTextRows(rows, t)
  return rows
}

export function writeTextTable(rows: readonly TextRow[], t: Translate): Uint8Array {
  validateTextRows(rows, t)
  const out = new BinaryWriter()
  out.u32(rows.length)
  for (const row of rows) {
    out.u32(row.id)
    out.ascf(row)
  }
  out.writeSafePackage()
  return out.finish()
}
