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

export type DatContainer = 'GamekitData413' | 'Lineage2Ver413'

export function detectDatContainer(data: Uint8Array): DatContainer | undefined {
  if (isGamekit413(data)) return 'GamekitData413'
  if (isLineage413(data)) return 'Lineage2Ver413'
}

export function validContainer(container: unknown, crcProfile: unknown): boolean {
  return (
    (container === undefined || container === 'GamekitData413' || container === 'Lineage2Ver413') &&
    (crcProfile === undefined ||
      (container === 'GamekitData413' &&
        (crcProfile === 'GamekitData413' || crcProfile === 'Lineage2Ver413')))
  )
}

export async function decodeDatContainer(data: Uint8Array): Promise<{
  payload: Uint8Array
  container: DatContainer
  crcProfile?: GamekitCrcProfile
}> {
  const container = detectDatContainer(data)
  if (container === 'GamekitData413') return { container, ...(await decodeGamekit413WithProfile(data)) }
  if (container === 'Lineage2Ver413') return { container, payload: await decodeLineage413(data) }
  throw Error('Unsupported DAT container header.')
}

export async function encodeDatContainer(
  payload: Uint8Array,
  container: DatContainer,
  crcProfile?: GamekitCrcProfile,
  onProgress?: ProgressListener,
): Promise<Uint8Array> {
  if (!validContainer(container, crcProfile)) throw Error('Invalid DAT container metadata.')
  if (container === 'GamekitData413') return encodeGamekit413(payload, crcProfile, onProgress)
  if (container === 'Lineage2Ver413') return encodeLineage413(payload, onProgress)
  throw Error('Unsupported DAT container header.')
}
