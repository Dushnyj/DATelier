// GamekitData413 container only; the enclosed DAT record format is independent.
import { MAX_BYTES } from './model.ts'

const name = 'GamekitData413'
const header = Uint8Array.from([...name].flatMap((char) => [char.charCodeAt(0), 0]))
const legacyCrcHeader = Uint8Array.from([...'Lineage2Ver413'].flatMap((char) => [char.charCodeAt(0), 0]))
export type GamekitCrcProfile = 'GamekitData413' | 'Lineage2Ver413'
export type EncodeProgress = {
  stage: 'compress' | 'encrypt' | 'checksum'
  completed: number
  total: number
}
export type ProgressListener = (progress: EncodeProgress) => void
const cipherSize = 128
const plainSize = 125
const chunkSize = 124
const tailSize = 20
const maxCompressed = Math.floor((MAX_BYTES - header.length - tailSize) / cipherSize) * chunkSize - 4
const publicExponent = 0x1dn
const privateExponent = BigInt(
  '0x30b4c2d798d47086145c75063c8e841e719776e400291d7838d3e6c4405b504c' +
    '6a07f8fca27f32b86643d2649d1d5f124cdd0bf272f0909dd7352fe10a77b34d' +
    '831043d9ae541f8263c6fe3d1c14c2f04e43a7253a6dda9a8c1562cbd493c1b63' +
    '1a1957618ad5dfe5ca28553f746e2fc6f2db816c7db223ec91e955081c1de65',
)
const modulus = BigInt(
  '0x75b4d6de5c016544068a1acf125869f43d2e09fc55b8b1e289556daf9b875763' +
    '5593446288b3653da1ce91c87bb1a5c18f16323495c55d7d72c0890a83f69bfd' +
    '1fd9434eb1c02f3e4679edfa43309319070129c267c85604d87bb65bae205de3' +
    '707af1d2108881abb567c3b3d069ae67c3a4c6a3aa93d26413d4c66094ae2039',
)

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

const hexBytes = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'))
function fromBytes(bytes: Uint8Array) {
  return BigInt('0x' + Array.from(bytes, (byte) => hexBytes[byte]).join(''))
}
function toBytes(value: bigint, size: number) {
  const hex = value.toString(16)
  if (hex.length > size * 2) throw new Gamekit413Error('Invalid RSA plain block length.')
  const padded = hex.padStart(size * 2, '0')
  const result = new Uint8Array(size)
  for (let i = 0; i < size; i++) result[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16)
  return result
}
function rsa(base: bigint, exponent: bigint) {
  let product = 1n
  base %= modulus
  while (exponent > 0n) {
    if (exponent & 1n) product = (product * base) % modulus
    exponent >>= 1n
    if (exponent) base = (base * base) % modulus
  }
  return product
}

// RSA encoding can take seconds on larger files. Yield to actual browser tasks,
// not only microtasks, between small batches to keep progress/controls responsive.
function taskBudget() {
  let deadline = performance.now() + 12
  return () => {
    if (performance.now() < deadline) return undefined
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        deadline = performance.now() + 12
        resolve()
      }, 0),
    )
  }
}

function byteStream(bytes: Uint8Array) {
  let offset = 0
  // Limit each compressed input chunk so a high compression ratio does not
  // send an entire file's expansion through the native stream at once.
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (offset === bytes.length) controller.close()
      else {
        const end = Math.min(offset + 4096, bytes.length)
        controller.enqueue(new Uint8Array(bytes.subarray(offset, end)))
        offset = end
      }
    },
  })
}
async function collect(stream: ReadableStream<Uint8Array>, limit: number, overflow: string) {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) {
        await reader.cancel().catch(() => undefined)
        throw new Gamekit413Error(overflow)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const result = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result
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

  const outer = new Uint8Array((blockBytes / cipherSize) * chunkSize)
  let used = 0
  const yieldTask = taskBudget()
  for (let pos = header.length; pos < end; pos += cipherSize) {
    const plain = toBytes(rsa(fromBytes(data.subarray(pos, pos + cipherSize)), publicExponent), plainSize)
    const size = plain[0]
    if (size > chunkSize) throw new Gamekit413Error('Invalid RSA chunk size.')
    if (size) {
      const start = plainSize - ((size + 3) & ~3)
      outer.set(plain.subarray(start, start + size), used)
      used += size
    }
    const pause = yieldTask()
    if (pause) await pause
  }
  if (used < 4) throw new Gamekit413Error('Missing compressed payload header.')
  const expectedSize = new DataView(outer.buffer).getUint32(0, true)
  if (expectedSize > MAX_BYTES) throw new Gamekit413Error('Payload exceeds 32 MiB.')
  let payload: Uint8Array
  try {
    payload = await collect(
      byteStream(outer.subarray(4, used)).pipeThrough(new DecompressionStream('deflate')),
      expectedSize,
      'Decompressed payload size exceeds the declared length.',
    )
  } catch (error) {
    if (error instanceof Gamekit413Error) throw error
    throw new Gamekit413Error('Invalid zlib stream.')
  }
  if (payload.length !== expectedSize) throw new Gamekit413Error('Decompressed payload size mismatch.')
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
  if (payload.length > MAX_BYTES) throw new Gamekit413Error('Payload exceeds 32 MiB.')
  onProgress?.({ stage: 'compress', completed: 0, total: 0 })
  let compressed: Uint8Array
  try {
    compressed = await collect(
      byteStream(payload).pipeThrough(new CompressionStream('deflate')),
      maxCompressed,
      'Encoded container would exceed 32 MiB.',
    )
  } catch (error) {
    if (error instanceof Gamekit413Error) throw error
    throw new Gamekit413Error('Could not compress the zlib stream.')
  }
  const outer = new Uint8Array(4 + compressed.length)
  new DataView(outer.buffer).setUint32(0, payload.length, true)
  outer.set(compressed, 4)

  const blockCount = Math.ceil(outer.length / chunkSize)
  const end = header.length + blockCount * cipherSize
  const out = new Uint8Array(end + tailSize)
  out.set(header)
  onProgress?.({ stage: 'encrypt', completed: 0, total: blockCount })
  const step = Math.max(1, Math.ceil(blockCount / 100))
  const yieldTask = taskBudget()
  for (let pos = 0, dest = header.length; pos < outer.length; pos += chunkSize, dest += cipherSize) {
    const chunk = outer.subarray(pos, pos + chunkSize)
    const plain = new Uint8Array(plainSize)
    plain[0] = chunk.length
    // The short final chunk is right-aligned in a 4-byte aligned slot.
    plain.set(chunk, plainSize - ((chunk.length + 3) & ~3))
    out.set(toBytes(rsa(fromBytes(plain), privateExponent), cipherSize), dest)
    const completed = (dest - header.length) / cipherSize + 1
    if (onProgress && (completed % step === 0 || completed === blockCount))
      onProgress({ stage: 'encrypt', completed, total: blockCount })
    const pause = yieldTask()
    if (pause) await pause
  }
  onProgress?.({ stage: 'checksum', completed: 0, total: 0 })
  new DataView(out.buffer).setUint32(end + 12, crc32(out.subarray(0, end), crcProfile), true)
  return out
}
