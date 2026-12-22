// The ordinary Lineage2/Gamekit header is 14 UTF-16LE code units. The
// standard 20-byte trailer carries the IEEE CRC32 of header + encoded body
// at offset 12, little-endian. Keep that independent of the body transform.
export const DAT_HEADER_SIZE = 28
export const DAT_TAIL_SIZE = 20
const CRC_OFFSET = 12

export function datHeader(tag: string): Uint8Array {
  if (!/^[\x00-\x7f]{14}$/.test(tag)) throw Error('Invalid DAT header tag.')
  return Uint8Array.from([...tag].flatMap((char) => [char.charCodeAt(0), 0]))
}

export function matchesDatHeader(data: Uint8Array, header: Uint8Array): boolean {
  return data.length >= header.length && header.every((byte, i) => data[i] === byte)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i >>> 0
})

// Some legacy files carry a renamed physical header; an explicit checksum
// prefix permits verification without a temporary full-size copy.
export function datChecksum(envelope: Uint8Array, prefix?: Uint8Array): number {
  let crc = 0xffffffff
  if (prefix) {
    if (prefix.length !== DAT_HEADER_SIZE) throw Error('Invalid DAT CRC header.')
    for (const byte of prefix) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  }
  for (const byte of prefix ? envelope.subarray(DAT_HEADER_SIZE) : envelope)
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

export function readDatChecksum(data: Uint8Array): number {
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
    data.length - DAT_TAIL_SIZE + CRC_OFFSET,
    true,
  )
}

export function writeDatChecksum(data: Uint8Array, prefix?: Uint8Array) {
  const end = data.length - DAT_TAIL_SIZE
  data.fill(0, end)
  new DataView(data.buffer, data.byteOffset, data.byteLength).setUint32(
    end + CRC_OFFSET,
    datChecksum(data.subarray(0, end), prefix),
    true,
  )
}

export function validStandardDatTail(data: Uint8Array, alternativePrefix?: Uint8Array): boolean {
  if (data.length < DAT_HEADER_SIZE + DAT_TAIL_SIZE) return false
  const end = data.length - DAT_TAIL_SIZE
  const checksum = readDatChecksum(data)
  const envelope = data.subarray(0, end)
  if (datChecksum(envelope) === checksum) return true
  if (alternativePrefix && datChecksum(envelope, alternativePrefix) === checksum) return true
  // The old Python encoder (and other legacy tooling) wrote a fixed marker
  // instead of a checksum. Only that specific historical marker is accepted.
  return data[data.length - 1] === 0x64 && data.subarray(end, -1).every((byte) => byte === 0)
}
