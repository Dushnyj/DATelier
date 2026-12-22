// A physical container describes the on-disk envelope, not the table layout
// or which header Gamekit used to calculate its CRC.
import {
  decodeGamekit413WithProfile,
  encodeGamekit413,
  isGamekit413,
  type GamekitCrcProfile,
  type ProgressListener,
} from './gamekit413.ts'
import { decodeLineage413, encodeLineage413, isLineage413 } from './lineage413.ts'
import { DAT_HEADER_SIZE } from './datChecksum.ts'
import {
  CLASSIC_DAT_CONTAINERS,
  decodeClassicDat,
  detectClassicDat,
  encodeClassicDat,
  isClassicDatContainer,
} from './lineageClassic.ts'

export { datKeyFilename } from './lineageClassic.ts'

export const DAT_CONTAINERS = [...CLASSIC_DAT_CONTAINERS, 'Lineage2Ver413', 'GamekitData413'] as const
export type DatContainer = (typeof DAT_CONTAINERS)[number]

export function isDatContainer(container: unknown): container is DatContainer {
  return DAT_CONTAINERS.some((tag) => tag === container)
}

export function detectDatContainer(data: Uint8Array): DatContainer | undefined {
  if (isGamekit413(data)) return 'GamekitData413'
  if (isLineage413(data)) return 'Lineage2Ver413'
  return detectClassicDat(data)
}

/** Recognize an ordinary-family header whose protocol is not implemented. */
export function unsupportedDatHeader(data: Uint8Array): string | undefined {
  if (data.length < DAT_HEADER_SIZE) return undefined
  const tag = new TextDecoder('utf-16le').decode(data.subarray(0, DAT_HEADER_SIZE))
  if (/^(Lineage2Ver|GamekitData)\d{3}$/.test(tag) && !isDatContainer(tag)) return tag
}

export function validContainer(container: unknown, crcProfile: unknown): boolean {
  return (
    (container === undefined || isDatContainer(container)) &&
    (crcProfile === undefined ||
      (container === 'GamekitData413' &&
        (crcProfile === 'GamekitData413' || crcProfile === 'Lineage2Ver413')))
  )
}

export async function decodeDatContainer(
  data: Uint8Array,
  filename?: string,
): Promise<{
  payload: Uint8Array
  container: DatContainer
  crcProfile?: GamekitCrcProfile
}> {
  const container = detectDatContainer(data)
  if (container === 'GamekitData413') return { container, ...(await decodeGamekit413WithProfile(data)) }
  if (container === 'Lineage2Ver413') return { container, payload: await decodeLineage413(data) }
  if (isClassicDatContainer(container))
    return { container, payload: await decodeClassicDat(data, container, filename) }
  throw Error('Unsupported DAT container header.')
}

export async function encodeDatContainer(
  payload: Uint8Array,
  container: DatContainer,
  crcProfile?: GamekitCrcProfile,
  onProgress?: ProgressListener,
  filename?: string,
): Promise<Uint8Array> {
  if (!validContainer(container, crcProfile)) throw Error('Invalid DAT container metadata.')
  if (container === 'GamekitData413') return encodeGamekit413(payload, crcProfile, onProgress)
  if (container === 'Lineage2Ver413') return encodeLineage413(payload, onProgress)
  if (isClassicDatContainer(container)) return encodeClassicDat(payload, container, onProgress, filename)
  throw Error('Unsupported DAT container header.')
}
