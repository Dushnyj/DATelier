import { Blowfish } from 'egoroof-blowfish'
import { MAX_BYTES } from './model.ts'
import {
  DAT_HEADER_SIZE,
  DAT_TAIL_SIZE,
  datHeader,
  matchesDatHeader,
  validStandardDatTail,
  writeDatChecksum,
} from './datChecksum.ts'
import type { ProgressListener } from './rsa413Payload.ts'

/** Ordinary, documented Lineage II XOR/Blowfish DAT formats. */
export const CLASSIC_DAT_CONTAINERS = [
  'Lineage2Ver111',
  'Lineage2Ver120',
  'Lineage2Ver121',
  'Lineage2Ver211',
  'Lineage2Ver212',
] as const
export type ClassicDatContainer = (typeof CLASSIC_DAT_CONTAINERS)[number]

const headers = CLASSIC_DAT_CONTAINERS.map((tag) => [tag, datHeader(tag)] as const)
const chunkSize = 256 * 1024 // divisible by the Blowfish 8-byte block size

export function detectClassicDat(data: Uint8Array): ClassicDatContainer | undefined {
  return headers.find(([, header]) => matchesDatHeader(data, header))?.[0]
}

export function isClassicDatContainer(tag: unknown): tag is ClassicDatContainer {
  return CLASSIC_DAT_CONTAINERS.some((container) => container === tag)
}

export function datKeyFilename(filename?: string): string {
  const basename = filename?.split(/[\\/]/).at(-1)
  if (!basename || basename === '.' || basename === '..' || basename.includes('\0'))
    throw Error('Lineage2Ver121: the actual DAT filename is required.')
  // Unlike locale-dependent Unicode lowercasing, the reference algorithm
  // folds the ASCII letters only and sums the resulting filename bytes.
  return basename.replace(/[A-Z]/g, (c) => c.toLowerCase())
}

function filenameKey(filename?: string): number {
  let key = 0
  for (const byte of new TextEncoder().encode(datKeyFilename(filename))) key = (key + byte) & 255
  return key
}

function xorPositionKey(index: number) {
  return (index ^ (index >>> 8)) & 255
}

function swapWords(data: Uint8Array) {
  for (let i = 0; i < data.length; i += 4) {
    const first = data[i]
    const second = data[i + 1]
    data[i] = data[i + 3]
    data[i + 1] = data[i + 2]
    data[i + 2] = second
    data[i + 3] = first
  }
}

function blowfish(container: 'Lineage2Ver211' | 'Lineage2Ver212') {
  // Ordinary published protocol parameters from l2encdec. Its implementation
  // includes the terminating NUL in the key and operates on LE 32-bit words.
  const key = container === 'Lineage2Ver211' ? "31==-%&@!^+][;'.]94-\0" : "[;'.]94-&@%!^+]-31==\0"
  return new Blowfish(new TextEncoder().encode(key), Blowfish.MODE.ECB, Blowfish.PADDING.PKCS5)
}

async function transform(
  body: Uint8Array,
  container: ClassicDatContainer,
  encrypt: boolean,
  filename?: string,
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  const out = Uint8Array.from(body)
  const total = Math.max(out.length, 1)
  onProgress?.({ stage: 'encrypt', completed: 0, total })
  let deadline = performance.now() + 16
  const yieldIfNeeded = async (position: number) => {
    onProgress?.({ stage: 'encrypt', completed: Math.min(position, total), total })
    if (performance.now() >= deadline && position < out.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      deadline = performance.now() + 16
    }
  }

  if (container === 'Lineage2Ver211' || container === 'Lineage2Ver212') {
    // The historical 211/212 algorithms transform *only* full blocks. The
    // last 0–7 bytes are stored verbatim, not padded or trimmed. ECB is used
    // here solely for compatibility with the actual protocol.
    const engine = blowfish(container)
    const fullSize = out.length - (out.length % 8)
    const paddingBlock = engine.encode(new Uint8Array(0))
    for (let offset = 0; offset < fullSize; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, fullSize)
      const block = out.subarray(offset, end)
      swapWords(block)
      if (encrypt) {
        // The small browser library provides padded ECB. Discard its one
        // extra PKCS5 block to implement raw, length-preserving ECB.
        block.set(engine.encode(block).subarray(0, block.length))
      } else {
        // Decode an explicitly padded stream so arbitrary trailing DAT bytes
        // cannot be mistaken for padding by the dependency.
        const padded = new Uint8Array(block.length + 8)
        padded.set(block)
        padded.set(paddingBlock, block.length)
        const decoded = engine.decode(padded, Blowfish.TYPE.UINT8_ARRAY)
        if (decoded.length !== block.length) throw Error(`${container}: invalid Blowfish block length.`)
        block.set(decoded)
      }
      swapWords(block)
      await yieldIfNeeded(end)
    }
  } else {
    const key = container === 'Lineage2Ver121' ? filenameKey(filename) : 0xac
    for (let offset = 0; offset < out.length; offset += chunkSize) {
      const end = Math.min(offset + chunkSize, out.length)
      if (container === 'Lineage2Ver120')
        for (let i = offset; i < end; i++) out[i] ^= xorPositionKey(i + 0xe6)
      else for (let i = offset; i < end; i++) out[i] ^= key
      await yieldIfNeeded(end)
    }
  }
  onProgress?.({ stage: 'encrypt', completed: total, total })
  return out
}

export async function decodeClassicDat(
  data: Uint8Array,
  container: ClassicDatContainer,
  filename?: string,
): Promise<Uint8Array> {
  if (!matchesDatHeader(data, datHeader(container))) throw Error(`${container}: invalid container header.`)
  if (data.length > MAX_BYTES) throw Error(`${container}: container exceeds 32 MiB.`)
  if (data.length < DAT_HEADER_SIZE + DAT_TAIL_SIZE) throw Error(`${container}: truncated container.`)
  if (!validStandardDatTail(data)) throw Error(`${container}: CRC32 mismatch.`)
  return transform(data.subarray(DAT_HEADER_SIZE, -DAT_TAIL_SIZE), container, false, filename)
}

export async function encodeClassicDat(
  payload: Uint8Array,
  container: ClassicDatContainer,
  onProgress?: ProgressListener,
  filename?: string,
): Promise<Uint8Array> {
  if (payload.length > MAX_BYTES - DAT_HEADER_SIZE - DAT_TAIL_SIZE)
    throw Error(`${container}: container exceeds 32 MiB.`)
  const encoded = await transform(payload, container, true, filename, onProgress)
  const out = new Uint8Array(encoded.length + DAT_HEADER_SIZE + DAT_TAIL_SIZE)
  out.set(datHeader(container))
  out.set(encoded, DAT_HEADER_SIZE)
  onProgress?.({ stage: 'checksum', completed: 0, total: 0 })
  writeDatChecksum(out)
  return out
}
