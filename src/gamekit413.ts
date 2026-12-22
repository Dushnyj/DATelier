// GamekitData413 container only; the enclosed DAT record format is independent.
import { MAX_BYTES } from './model.ts'
import {
  DAT_TAIL_SIZE,
  datHeader,
  datChecksum,
  matchesDatHeader,
  readDatChecksum,
  writeDatChecksum,
} from './datChecksum.ts'
import {
  cipherSize,
  decodeRsa413Payload,
  encodeRsa413Payload,
  type ProgressListener,
} from './rsa413Payload.ts'

export type { EncodeProgress, ProgressListener } from './rsa413Payload.ts'

const name = 'GamekitData413'
const header = datHeader(name)
const legacyCrcHeader = datHeader('Lineage2Ver413')
export type GamekitCrcProfile = 'GamekitData413' | 'Lineage2Ver413'
const tailSize = DAT_TAIL_SIZE

class Gamekit413Error extends Error {
  constructor(message: string) {
    super(name + ': ' + message)
  }
}

export function isGamekit413(data: Uint8Array): boolean {
  return matchesDatHeader(data, header)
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
  const expectedCrc = readDatChecksum(data)
  const envelope = data.subarray(0, end)
  let crcProfile: GamekitCrcProfile = 'GamekitData413'
  if (datChecksum(envelope) !== expectedCrc) {
    crcProfile = 'Lineage2Ver413'
    // Some original files have the Gamekit header on disk but retain the
    // CRC calculated before the header was changed.
    if (datChecksum(envelope, legacyCrcHeader) !== expectedCrc) throw new Gamekit413Error('CRC32 mismatch.')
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
  onProgress?.({ stage: 'checksum', completed: 0, total: 0 })
  writeDatChecksum(out, crcProfile === 'Lineage2Ver413' ? legacyCrcHeader : undefined)
  return out
}
