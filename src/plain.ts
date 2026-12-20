// Plain SystemMsg records: counted rows, compact-length strings, trailing marker.
// Deliberately separate from document containers. No external runtime or file upload.
import {
  bgraOrder,
  blank,
  MAX_ROWS,
  MAX_TEXT,
  modeKey,
  isFlame,
  validate,
  type Layout,
  type Row,
  type StringKey,
  type Translate,
} from './model.ts'

const decoder = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true })
const trailer = 'SafePackage'
class Reader {
  view: DataView
  pos = 0
  constructor(data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  }
  u8() {
    return this.view.getUint8(this.pos++)
  }
  u32() {
    const n = this.view.getUint32(this.pos, true)
    this.pos += 4
    return n
  }
  string() {
    const h = this.u8(),
      wide = !!(h & 128)
    const size = (h & 63) + (h & 64 ? this.u8() * 64 : 0)
    let text = ''
    if (size > 0) {
      if (wide) {
        const n = (size - 1) * 2
        if (n + 2 > this.view.byteLength - this.pos) throw Error('ASCF')
        text = decoder.decode(new Uint8Array(this.view.buffer, this.view.byteOffset + this.pos, n))
        this.pos += n
        if (this.u8()) throw Error('UTF-16')
      } else {
        const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + this.pos, size - 1)
        text = String.fromCharCode(...bytes)
        this.pos += size - 1
      }
      if (this.u8() !== 0) throw Error('ASCF')
    }
    return { text, mode: wide ? ('u' as const) : ('a' as const) }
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
  if (s.string().text !== trailer || s.pos !== data.length) throw Error('End')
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

class Writer {
  buffer = new Uint8Array(4096)
  pos = 0
  byte(n: number) {
    if (this.pos === this.buffer.length) {
      const grown = new Uint8Array(this.pos * 2)
      grown.set(this.buffer)
      this.buffer = grown
    }
    this.buffer[this.pos++] = n
  }
  u32(n: number) {
    for (let i = 0; i < 32; i += 8) this.byte(n >>> i)
  }
  string(s: string, wide = false) {
    if (s.length > MAX_TEXT) throw Error('ASCF')
    const n = s.length ? s.length + 1 : 0
    this.byte((wide ? 128 : 0) | (n > 63 ? 64 : 0) | (n & 63))
    if (n > 63) this.byte(n >>> 6)
    for (let i = 0; i < n; i++) {
      const c = i === n - 1 ? 0 : s.charCodeAt(i)
      this.byte(c)
      if (wide) this.byte(c >>> 8)
    }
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
  out.string(trailer)
  return out.buffer.slice(0, out.pos)
}
