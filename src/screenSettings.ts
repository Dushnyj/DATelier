import type { Translate } from './model.ts'

// Position 0 is intentionally the lower-left disabled cell in the Scryde selector.
export const screenPositionGrid = [1, 2, 3, 4, 5, 6, 0, 7, 8] as const

const positions = [
  ['Выключено', 'Off', 'center center'],
  ['Верх слева', 'Top left', 'start start'],
  ['Верх по центру', 'Top center', 'start center'],
  ['Верх справа', 'Top right', 'start end'],
  ['Середина слева', 'Middle left', 'center start'],
  ['Центр', 'Center', 'center center'],
  ['Середина справа', 'Middle right', 'center end'],
  ['Низ по центру', 'Bottom center', 'end center'],
  ['Низ справа', 'Bottom right', 'end end'],
] as const

export function positionLabel(position: number, t: Translate) {
  const entry = positions[position]
  return entry ? t(entry[0], entry[1]) : t('Неизвестно', 'Unknown')
}

export function positionPlacement(position: number) {
  return positions[position]?.[2] ?? 'center center'
}

/** Illustrative timing for the browser preview, not client runtime timing. */
export function screenPreviewAnimation(speed: number) {
  return speed === 1 ? '0.42s' : speed === 11 ? '1.1s' : '0s'
}

export function screenPreviewTimeout(duration: number) {
  return Math.min(2147483647, Math.max(1, duration) * 1000)
}
