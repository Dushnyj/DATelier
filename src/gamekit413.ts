// GamekitData413 container only; the enclosed DAT record format is independent.
import { MAX_BYTES } from './model.ts'
import {
  cipherSize,
  decodeRsa413Payload,
  encodeRsa413Payload,
  type ProgressListener,
} from './rsa413Payload.ts'

export type { EncodeProgress, ProgressListener } from './rsa413Payload.ts'

const name = 'GamekitData413'
const header = Uint8Array.from([...name].flatMap((char) => [char.charCodeAt(0), 0]))
const legacyCrcHeader = Uint8Array.from([...'Lineage2Ver413'].flatMap((char) => [char.charCodeAt(0), 0]))
export type GamekitCrcProfile = 'GamekitData413' | 'Lineage2Ver413'
const tailSize = 20

class Gamekit413Error extends Error {
  constructor(message: string) {
    super(name + ': ' + message)
  }
}

export function isGamekit413(data: Uint8Array): boolean {
  return header.every((byte, i) => data[i] === byte)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i >>> 0
})
function crc32(data: Uint8Array, profile: GamekitCrcProfile) {
  let crc = 0xffffffff
  // Some original High Five files have the Gamekit header on disk but use
  // the checksum of the original Lineage2Ver413 header before its replacement.
  const prefix = profile === 'Lineage2Ver413' ? legacyCrcHeader : header
  for (const byte of prefix) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  for (const byte of data.subarray(header.length)) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

export async function decodeGamekit413WithProfile(
  data: Uint8Array,
): Promise<{ payload: Uint8Array; crcProfile: GamekitCrcProfile }> {
  if (!isGamekit413(data)) throw new Gamekit413Error('Invalid container header.')
  if (data.length > MAX_BYTES) throw new Gamekit413Error('Container exceeds 32 MiB.')
  const end = data.length - tailSize
  if (end < header.length) throw new Gamekit413Error('Truncated container.')
  const blockBytes = end - header.length
  if (blockBytes % cipherSize) throw new Gamekit413Error('RSA stream is not divisible by 128 bytes.')
  const expectedCrc = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(end + 12, true)
  const envelope = data.subarray(0, end)
  let crcProfile: GamekitCrcProfile = 'GamekitData413'
  if (crc32(envelope, crcProfile) !== expectedCrc) {
    crcProfile = 'Lineage2Ver413'
    if (crc32(envelope, crcProfile) !== expectedCrc) throw new Gamekit413Error('CRC32 mismatch.')
  }

  const payload = await decodeRsa413Payload(data.subarray(header.length, end), name)
  return { payload, crcProfile }
}

export async function decodeGamekit413(data: Uint8Array): Promise<Uint8Array> {
  return (await decodeGamekit413WithProfile(data)).payload
}

export async function encodeGamekit413(
  payload: Uint8Array,
  crcProfile: GamekitCrcProfile = 'GamekitData413',
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  const out = await encodeRsa413Payload(payload, header, tailSize, name, onProgress)
  const end = out.length - tailSize
  onProgress?.({ stage: 'checksum', completed: 0, total: 0 })
  new DataView(out.buffer).setUint32(end + 12, crc32(out.subarray(0, end), crcProfile), true)
  return out
}
