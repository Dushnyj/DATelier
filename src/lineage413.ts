// Standard Lineage II Ver413 envelope. Header/trailer are separate from the
// GamekitData413 checksum convention; only the 413 RSA/zlib payload is shared.
import { MAX_BYTES } from './model.ts'
import {
  cipherSize,
  decodeRsa413Payload,
  encodeRsa413Payload,
  Rsa413Error,
  type ProgressListener,
} from './rsa413Payload.ts'

const name = 'Lineage2Ver413'
const header = Uint8Array.from([...name].flatMap((char) => [char.charCodeAt(0), 0]))
const tailSize = 20

export function isLineage413(data: Uint8Array): boolean {
  return header.every((byte, i) => data[i] === byte)
}

export async function decodeLineage413(data: Uint8Array): Promise<Uint8Array> {
  if (!isLineage413(data)) throw new Rsa413Error(name, 'Invalid container header.')
  if (data.length > MAX_BYTES) throw new Rsa413Error(name, 'Container exceeds 32 MiB.')
  const end = data.length - tailSize
  if (end < header.length) throw new Rsa413Error(name, 'Truncated container.')
  if ((end - header.length) % cipherSize)
    throw new Rsa413Error(name, 'RSA stream is not divisible by 128 bytes.')
  // The legacy Lineage2Ver413 reader skips its 20-byte trailer. Some standard
  // copies have a different trailer; the payload is verified by RSA/zlib and size.
  return decodeRsa413Payload(data.subarray(header.length, end), name)
}

export async function encodeLineage413(
  payload: Uint8Array,
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  const out = await encodeRsa413Payload(payload, header, tailSize, name, onProgress)
  // Match the standard legacy encoder, not the Gamekit CRC trailer.
  out[out.length - 1] = 0x64
  return out
}
