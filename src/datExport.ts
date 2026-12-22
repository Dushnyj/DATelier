import { datKeyFilename, validContainer, type DatContainer } from './datContainer.ts'
import type { GamekitCrcProfile } from './gamekit413.ts'
import type { Format } from './model.ts'

export const DEFAULT_DAT_CONTAINER = 'Lineage2Ver413' as const
export const SCRYDE_DAT_CONTAINER = 'GamekitData413' as const

/** An explicit DAT target. Omitting the options preserves the document format;
 * passing options with no container requests an unencrypted DAT. */
export type DatExportOptions = {
  container?: DatContainer
  crcProfile?: GamekitCrcProfile
  filename: string
}

type DatSource = {
  name: string
  sourceFilename?: string
  format: Format
  container?: DatContainer
  crcProfile?: GamekitCrcProfile
}

export function resolveDatExport(doc: DatSource, options?: DatExportOptions) {
  if (!validContainer(doc.container, doc.crcProfile)) throw Error('Invalid DAT container metadata.')
  if (options && !validContainer(options.container, options.crcProfile))
    throw Error('Invalid DAT target container metadata.')
  const container = options ? options.container : doc.container
  const filename =
    options?.filename ?? (doc.format === 'dat' ? doc.name : doc.name.replace(/\.[^.]+$/, '') + '.dat')
  const crcProfile =
    container === 'GamekitData413'
      ? (options?.crcProfile ??
        (doc.container === 'GamekitData413' ? (doc.crcProfile ?? 'GamekitData413') : 'GamekitData413'))
      : undefined
  if (!validContainer(container, crcProfile)) throw Error('Invalid DAT container metadata.')
  if (!filename || /[<>:"/\\|?*\u0000-\u001f]/.test(filename)) throw Error('Invalid DAT filename.')

  return {
    container,
    crcProfile,
    filename,
    // Protocol 121 depends on the physical filename, not just the decoded rows.
    // A rename must re-encode even when the file's contents have not changed.
    preservesOriginal:
      container === doc.container &&
      (container !== 'GamekitData413' || crcProfile === (doc.crcProfile ?? 'GamekitData413')) &&
      (container !== 'Lineage2Ver121' ||
        datKeyFilename(filename) === datKeyFilename(doc.sourceFilename ?? doc.name)),
  }
}
