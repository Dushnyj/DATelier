// Shared primitives for counted, little-endian DAT records with compact ASCF strings.
import { MAX_TEXT, type Mode } from './model.ts'

const decoder = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true })
export const safePackage = 'SafePackage'
export const safePackageSize = 1 + safePackage.length + 1

export type AscfValue = { text: string; mode: Mode; terminated: boolean }

// Packed High Five counters: six magnitude bits in byte 0 (0x40 continues),
// then seven per byte (0x80 continues). Byte 0's 0x80 is a flag used by ASCF
// for UTF-16LE, and denotes a negative value for a signed compact index.
export function packedCountSize(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 0x7fffffff) throw Error('Packed count range')
  let size = 1
  for (let rest = Math.floor(n / 64); rest; rest = Math.floor(rest / 128)) size++
  return size
}

export class BinaryReader {
  readonly view: DataView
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

  i32() {
    const n = this.view.getInt32(this.pos, true)
    this.pos += 4
    return n
  }

  get remaining() {
    return this.view.byteLength - this.pos
  }

  // High Five UNICODE is a UINT32 byte count followed by exact UTF-16LE.
  // Unlike ASCF, a NUL code unit is part of the text, not a length flag.
  unicode(maxChars: number) {
    const bytes = this.u32()
    if (bytes % 2 !== 0 || bytes > maxChars * 2 || bytes > this.remaining) throw Error('UNICODE length')
    const decoded = decoder.decode(new Uint8Array(this.view.buffer, this.view.byteOffset + this.pos, bytes))
    this.pos += bytes
    return decoded
  }

  private packedMagnitude(first: number, max: number, canonical: boolean) {
    let n = first & 63
    if (n > max) throw Error('Packed count limit')
    if (!(first & 64)) return n
    for (let i = 0, weight = 64; i < 4; i++, weight *= 128) {
      const next = this.u8()
      const magnitude = next & 127
      n += magnitude * weight
      if (n > max) throw Error('Packed count limit')
      if (!(next & 128)) {
        if (canonical && !magnitude) throw Error('Noncanonical packed count')
        return n
      }
    }
    throw Error('Packed count overflow')
  }

  packedCount(max: number, canonical = true) {
    const first = this.u8()
    if (first & 128) throw Error('Negative packed count')
    return this.packedMagnitude(first, max, canonical)
  }

  ascf(canonical = false): AscfValue {
    const h = this.u8()
    const wide = !!(h & 128)
    const size = this.packedMagnitude(h, MAX_TEXT + 1, canonical)
    const length = size * (wide ? 2 : 1)
    if (length > this.view.byteLength - this.pos) throw Error('ASCF bounds')
    const bytes = new Uint8Array(this.view.buffer, this.view.byteOffset + this.pos, length)
    const decoded = wide ? decoder.decode(bytes) : String.fromCharCode(...bytes)
    this.pos += length
    const terminated = decoded.endsWith('\0')
    return { text: terminated ? decoded.slice(0, -1) : decoded, mode: wide ? 'u' : 'a', terminated }
  }

  expectSafePackage() {
    const marker = this.ascf(true)
    if (
      marker.text !== safePackage ||
      marker.mode !== 'a' ||
      !marker.terminated ||
      this.pos !== this.view.byteLength
    )
      throw Error('SafePackage')
  }
}

export class BinaryWriter {
  buffer: Uint8Array<ArrayBuffer>
  pos = 0

  constructor(capacity = 4096) {
    this.buffer = new Uint8Array(Math.max(1, capacity))
  }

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

  unicode(text: string) {
    this.u32(text.length * 2)
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      this.byte(c)
      this.byte(c >>> 8)
    }
  }

  private packedMagnitude(n: number, flag: number) {
    packedCountSize(n) // validates before writing any bytes
    this.byte(flag | (n > 63 ? 64 : 0) | (n & 63))
    for (let rest = Math.floor(n / 64); rest; rest = Math.floor(rest / 128)) {
      this.byte((rest > 127 ? 128 : 0) | (rest & 127))
    }
  }

  packedCount(n: number) {
    this.packedMagnitude(n, 0)
  }

  ascf({ text, mode, terminated }: AscfValue) {
    if (text.length > MAX_TEXT) throw Error('ASCF length')
    const n = text.length + Number(terminated)
    const wide = mode === 'u'
    this.packedMagnitude(n, wide ? 128 : 0)
    for (let i = 0; i < n; i++) {
      const c = i < text.length ? text.charCodeAt(i) : 0
      this.byte(c)
      if (wide) this.byte(c >>> 8)
    }
  }

  writeSafePackage() {
    this.ascf({ text: safePackage, mode: 'a', terminated: true })
  }

  finish() {
    return this.pos === this.buffer.length ? this.buffer : this.buffer.slice(0, this.pos)
  }
}
