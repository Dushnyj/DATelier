// Standard Lineage II Ver413 envelope. Header/trailer are separate from the
// GamekitData413 checksum convention; only the 413 RSA/zlib payload is shared.
import { MAX_BYTES } from './model.ts'
import {
  DAT_TAIL_SIZE,
  datHeader,
  matchesDatHeader,
  validStandardDatTail,
  writeDatChecksum,
} from './datChecksum.ts'
import {
  cipherSize,
  decodeRsa413Payload,
  encodeRsa413Payload,
  Rsa413Error,
  type ProgressListener,
} from './rsa413Payload.ts'

const name = 'Lineage2Ver413'
const header = datHeader(name)
const formerGamekitHeader = datHeader('GamekitData413')
const tailSize = DAT_TAIL_SIZE

export function isLineage413(data: Uint8Array): boolean {
  return matchesDatHeader(data, header)
}

export async function decodeLineage413(data: Uint8Array): Promise<Uint8Array> {
  if (!isLineage413(data)) throw new Rsa413Error(name, 'Invalid container header.')
  if (data.length > MAX_BYTES) throw new Rsa413Error(name, 'Container exceeds 32 MiB.')
  const end = data.length - tailSize
  if (end < header.length) throw new Rsa413Error(name, 'Truncated container.')
  if ((end - header.length) % cipherSize)
    throw new Rsa413Error(name, 'RSA stream is not divisible by 128 bytes.')
  // Accept both genuine CRC32 and the known historical CRC of an already
  // normalized Gamekit header, plus the old fixed 0x64 trailer.
  if (!validStandardDatTail(data, formerGamekitHeader)) throw new Rsa413Error(name, 'CRC32 mismatch.')
  return decodeRsa413Payload(data.subarray(header.length, end), name)
}

export async function encodeLineage413(
  payload: Uint8Array,
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  const out = await encodeRsa413Payload(payload, header, tailSize, name, onProgress)
  onProgress?.({ stage: 'checksum', completed: 0, total: 0 })
  writeDatChecksum(out)
  return out
}
