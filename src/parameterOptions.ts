import { latin, type Mode, type Translate } from './model.ts'

// The presets and speed meanings come from the original Scryde SystemMsg editor.
// Merge observed document values instead of dropping unrecognized client codes.
const groupPresets = [0, 1, 2, 3, 4, 5, 6, 7, 8]
const typePresets = [
  'none',
  'damage',
  'battle',
  'server',
  'popup',
  'error',
  'petition',
  'siege',
  'useitems',
  'popupwithmsg',
]

export function groupOptions(known: readonly number[], current: number): [number, string][] {
  return [...new Set([...groupPresets, ...known, current])]
    .sort((a, b) => a - b)
    .map((value) => [value, String(value)])
}

export function typeOptions(t: Translate, known: readonly string[], current: string): [string, string][] {
  return [...new Set(['', ...typePresets, ...known, current])]
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((value) => [value, value || t('Пусто', 'Empty')])
}

export function speedOptions(t: Translate, current: number, raw = false): [number, string][] {
  const names = new Map([
    [0, t('Мгновенно', 'Instant')],
    [1, t('Медленно', 'Slow')],
    [11, t('Плавно', 'Smooth')],
  ])
  return [...new Set([...names.keys(), current])]
    .sort((a, b) => a - b)
    .map((value) => {
      const name = names.get(value)
      return [value, raw || !name ? `${value} (${name ?? t('Неизвестно', 'Unknown')})` : name]
    })
}

export function encodingOptions(
  t: Translate,
  text: string,
): { value: Mode; label: string; disabled: boolean }[] {
  return [
    { value: 'a', label: t('a · Latin-1 (8 бит)', 'a · Latin-1 (8-bit)'), disabled: !latin(text) },
    { value: 'u', label: 'u · UTF-16LE', disabled: false },
  ]
}
