// Shared 413 RSA/zlib payload codec; each physical container owns its own header and trailer.
import { MAX_BYTES } from './model.ts'

export type EncodeProgress = {
  stage: 'compress' | 'encrypt' | 'checksum'
  completed: number
  total: number
}
export type ProgressListener = (progress: EncodeProgress) => void
export const cipherSize = 128
const plainSize = 125
const chunkSize = 124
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

export class Rsa413Error extends Error {
  constructor(name: string, message: string) {
    super(name + ': ' + message)
  }
}

const hexBytes = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'))
function fromBytes(bytes: Uint8Array) {
  return BigInt('0x' + Array.from(bytes, (byte) => hexBytes[byte]).join(''))
}
function toBytes(value: bigint, size: number, name: string) {
  const hex = value.toString(16)
  if (hex.length > size * 2) throw new Rsa413Error(name, 'Invalid RSA plain block length.')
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
async function collect(stream: ReadableStream<Uint8Array>, limit: number, overflow: string, name: string) {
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
        throw new Rsa413Error(name, overflow)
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

export async function decodeRsa413Payload(blocks: Uint8Array, name: string): Promise<Uint8Array> {
  const blockBytes = blocks.length
  if (blockBytes % cipherSize) throw new Rsa413Error(name, 'RSA stream is not divisible by 128 bytes.')
  const outer = new Uint8Array((blockBytes / cipherSize) * chunkSize)
  let used = 0
  const yieldTask = taskBudget()
  for (let pos = 0; pos < blocks.length; pos += cipherSize) {
    const plain = toBytes(
      rsa(fromBytes(blocks.subarray(pos, pos + cipherSize)), publicExponent),
      plainSize,
      name,
    )
    const size = plain[0]
    if (size > chunkSize) throw new Rsa413Error(name, 'Invalid RSA chunk size.')
    if (size) {
      const start = plainSize - ((size + 3) & ~3)
      outer.set(plain.subarray(start, start + size), used)
      used += size
    }
    const pause = yieldTask()
    if (pause) await pause
  }
  if (used < 4) throw new Rsa413Error(name, 'Missing compressed payload header.')
  const expectedSize = new DataView(outer.buffer).getUint32(0, true)
  if (expectedSize > MAX_BYTES) throw new Rsa413Error(name, 'Payload exceeds 32 MiB.')
  let payload: Uint8Array
  try {
    payload = await collect(
      byteStream(outer.subarray(4, used)).pipeThrough(new DecompressionStream('deflate')),
      expectedSize,
      'Decompressed payload size exceeds the declared length.',
      name,
    )
  } catch (error) {
    if (error instanceof Rsa413Error) throw error
    throw new Rsa413Error(name, 'Invalid zlib stream.')
  }
  if (payload.length !== expectedSize) throw new Rsa413Error(name, 'Decompressed payload size mismatch.')
  return payload
}

// Allocate the final envelope once. Its caller supplies the container-specific trailer.
export async function encodeRsa413Payload(
  payload: Uint8Array,
  header: Uint8Array,
  tailSize: number,
  name: string,
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  const maxCompressed = Math.floor((MAX_BYTES - header.length - tailSize) / cipherSize) * chunkSize - 4
  if (payload.length > MAX_BYTES) throw new Rsa413Error(name, 'Payload exceeds 32 MiB.')
  onProgress?.({ stage: 'compress', completed: 0, total: 0 })
  let compressed: Uint8Array
  try {
    compressed = await collect(
      byteStream(payload).pipeThrough(new CompressionStream('deflate')),
      maxCompressed,
      'Encoded container would exceed 32 MiB.',
      name,
    )
  } catch (error) {
    if (error instanceof Rsa413Error) throw error
    throw new Rsa413Error(name, 'Could not compress the zlib stream.')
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
    out.set(toBytes(rsa(fromBytes(plain), privateExponent), cipherSize, name), dest)
    const completed = (dest - header.length) / cipherSize + 1
    if (onProgress && (completed % step === 0 || completed === blockCount))
      onProgress({ stage: 'encrypt', completed, total: blockCount })
    const pause = yieldTask()
    if (pause) await pause
  }
  return out
}
