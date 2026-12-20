// Plain SystemMsg records: counted rows, compact-length strings, trailing marker.
// Deliberately separate from document containers. No external runtime or file upload.
import {
  bgraOrder,
  blank,
  MAX_ROWS,
  modeKey,
  isFlame,
  validate,
  type Layout,
  type Row,
  type StringKey,
  type Translate,
} from './model.ts'
import { BinaryReader, BinaryWriter, safePackage } from './binary.ts'

class Reader extends BinaryReader {
  string() {
    const { text, mode, terminated } = this.ascf()
    // Both supported SystemMsg layouts require a terminator on nonempty strings.
    if (text && !terminated) throw Error('ASCF')
    return { text, mode }
  }
  field(row: Row, key: StringKey) {
    const { text, mode } = this.string()
    row[key] = text
    row[modeKey(key)] = mode
  }
}
function parseLayout(data: Uint8Array, layout: Layout) {
  const s = new Reader(data),
    n = s.u32(),
    flame = isFlame(layout),
    rows: Row[] = []
  if (n > MAX_ROWS || n * 41 > data.length) throw Error('Size')
  for (let i = 0; i < n; i++) {
    const row = blank(s.u32())
    row.unk0 = s.u32()
    s.field(row, 'message')
    row.group = s.u32()
    for (const key of bgraOrder) row[key] = s.u8()
    if (flame) {
      row.itemSound = String(s.u32() || '')
      row.sysMsgRef = String(s.u32() || '')
      row.unk2 = s.u32()
    } else {
      s.field(row, 'itemSound')
      s.field(row, 'sysMsgRef')
    }
    row.position = s.u32()
    row.unk11 = s.u32()
    row.duration = s.u32()
    row.speed = s.u32()
    row.head = s.u32()
    s.field(row, 'subMessage')
    if (flame) {
      s.field(row, 'screenParam')
      s.field(row, 'gfxSubMessage')
      s.field(row, 'gfxScreenParam')
    }
    s.field(row, 'type')
    rows.push(row)
  }
  if (s.string().text !== safePackage || s.pos !== data.length) throw Error('End')
  return rows
}
export function readPlain(data: Uint8Array, t: Translate, expected?: Layout) {
  const layouts: Layout[] = expected ? [expected] : ['Interlude', 'TheSourceOfFlame']
  for (const layout of layouts) {
    let rows: Row[]
    try {
      rows = parseLayout(data, layout)
    } catch {
      continue
    }
    validate(rows, layout, t)
    return { rows, layout }
  }
  throw Error(
    t(
      'Файл не распознан. Нужен открытый SystemMsg DAT, табличный TXT/TSV или проект DATelier JSON.',
      'File not recognized. Use a plain SystemMsg DAT, tabular TXT/TSV or a DATelier JSON project.',
    ),
  )
}

class Writer extends BinaryWriter {
  string(s: string, wide = false) {
    this.ascf({ text: s, mode: wide ? 'u' : 'a', terminated: !!s })
  }
  field(row: Row, key: StringKey) {
    this.string(row[key], row[modeKey(key)] === 'u')
  }
}
export function writePlain(rows: Row[], layout: Layout) {
  const out = new Writer(),
    flame = isFlame(layout)
  out.u32(rows.length)
  for (const r of rows) {
    out.u32(r.id)
    out.u32(r.unk0)
    out.field(r, 'message')
    out.u32(r.group)
    for (const key of bgraOrder) out.byte(r[key])
    if (flame) {
      out.u32(+r.itemSound)
      out.u32(+r.sysMsgRef)
      out.u32(r.unk2)
    } else {
      out.field(r, 'itemSound')
      out.field(r, 'sysMsgRef')
    }
    out.u32(r.position)
    out.u32(r.unk11)
    out.u32(r.duration)
    out.u32(r.speed)
    out.u32(r.head)
    out.field(r, 'subMessage')
    if (flame) {
      out.field(r, 'screenParam')
      out.field(r, 'gfxSubMessage')
      out.field(r, 'gfxScreenParam')
    }
    out.field(r, 'type')
  }
  out.writeSafePackage()
  return out.finish()
}
