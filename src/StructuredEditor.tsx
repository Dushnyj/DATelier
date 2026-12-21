import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  ListPlus,
  PencilLine,
  Plus,
  RotateCcw,
  SearchX,
  Trash2,
} from 'lucide-react'
import type { AscfValue } from './binary.ts'
import { latin, MAX_TEXT } from './model.ts'
import {
  getStructuredProfile,
  type StructuredField,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import {
  MAX_STRUCTURED_LIST,
  MAX_UNICODE_TEXT,
  type StructuredRow,
  type StructuredValue,
} from './structuredTable.ts'
import { HintButton, Query, useT } from './ui.tsx'
import './structured-editor.css'

interface Props {
  profile: StructuredProfileId
  rows: StructuredRow[]
  id: string | null
  reveal: number
  modified: ReadonlySet<string>
  original?: StructuredRow
  choose: (id: string) => void
  add: () => void
  update: (patch: Partial<StructuredRow['values']>, separateEdit?: boolean) => void
  duplicate: () => void
  remove: () => void
  reset: () => void
  back: () => void
}

type Tab = 'basic' | 'set' | 'enchant' | 'advanced'
function fieldTab(field: StructuredField): Tab {
  if (field.group === 'set' || field.group === 'enchant') return field.group
  return field.section === 'advanced' ? 'advanced' : 'basic'
}

function textValue(value: StructuredValue | undefined): string {
  if (value === undefined) return ''
  if (Array.isArray(value)) return value.join(' · ')
  if (typeof value === 'object') return value.text
  return String(value)
}
function displayText(value: StructuredValue | undefined) {
  return textValue(value)
    .replace(/\0/g, '␀')
    .replace(/\r\n?|\n/g, ' ↵ ')
}

function StructuredDictionary({ profile, rows, id, reveal, modified, choose, add }: Props) {
  const descriptor = getStructuredProfile(profile)
  const t = useT()
  const lookup = (key: string) => descriptor.fields.find((f) => f.key === key)!
  const secondary = descriptor.secondaryField
  const [query, setQuery] = useState('')
  const [changedOnly, setChangedOnly] = useState(false)
  const [descending, setDescending] = useState(false)
  const sorted = useMemo(() => {
    const compare = (a: StructuredRow, b: StructuredRow) => {
      for (const key of descriptor.keyFields) {
        const delta = Number(a.values[key]) - Number(b.values[key])
        if (delta) return descending ? -delta : delta
      }
      return 0
    }
    // The originals are usually already in key order. Preserve that linear path
    // while typing; only sort a copy when the order actually differs.
    if (rows.every((row, i) => !i || compare(rows[i - 1], row) <= 0)) return rows
    return [...rows].sort(compare)
  }, [rows, descriptor, descending])
  // Only a changed record needs its normalized search text rebuilt. This matters
  // for SkillName's 73k rows with long descriptions; search remains independent
  // of the current selection and works over the entire collection.
  const textIndex = useRef(new WeakMap<StructuredRow, string>())
  const items = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    const compound = descriptor.keyFields.length > 1 && /^(\d+)\s*[:/ ]\s*(\d+)$/.exec(search)
    const exactKey = compound && Number(compound[1]) + ':' + Number(compound[2])
    if (!search && !changedOnly) return sorted
    return sorted.filter((row) => {
      if (changedOnly && !modified.has(row.id)) return false
      if (!search) return true
      if (exactKey) return row.id === exactKey
      if (row.id.includes(search)) return true
      let text = textIndex.current.get(row)
      if (text === undefined) {
        text = descriptor.fields
          .filter((f) => f.kind === 'ascf' || f.kind === 'unicode' || f.kind === 'unicodeList')
          .map((f) => textValue(row.values[f.key]))
          .join('\n')
          .toLocaleLowerCase()
        textIndex.current.set(row, text)
      }
      return text.includes(search)
    })
  }, [sorted, changedOnly, modified, query, descriptor])

  const list = useRef<HTMLDivElement>(null)
  const lastReveal = useRef(-1)
  const pendingReveal = useRef(false)
  const lastSelection = useRef<string | null>(null)
  const [viewport, setViewport] = useState({ height: 720, top: 0, rowHeight: 24 })
  const { height, top, rowHeight } = viewport
  const index = useMemo(() => items.findIndex((row) => row.id === id), [items, id])
  const first = Math.max(0, Math.min(items.length, Math.floor(top / rowHeight) - 6))
  const end = Math.min(items.length, Math.ceil((top + height) / rowHeight) + 6)
  const page = Math.max(1, Math.floor(height / rowHeight) - 1)
  const filtered = !!query.trim() || changedOnly
  function clear() {
    setQuery('')
    setChangedOnly(false)
  }
  useLayoutEffect(() => {
    const el = list.current!
    const measure = () => {
      if (!el.clientHeight) return
      const rowHeight = parseFloat(getComputedStyle(el).getPropertyValue('--row-h')) || 24
      setViewport({ height: el.clientHeight, top: el.scrollTop, rowHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    list.current!.scrollTop = 0
    setViewport((v) => ({ ...v, top: 0 }))
  }, [query, changedOnly, descending])
  useLayoutEffect(() => {
    const el = list.current!
    if (lastReveal.current !== reveal) {
      lastReveal.current = reveal
      pendingReveal.current = true
    }
    if (pendingReveal.current && index < 0 && id !== null && filtered) {
      clear()
      return
    }
    if (index < 0 || !el.clientHeight) return
    const selectionChanged = lastSelection.current !== id
    lastSelection.current = id
    if (!pendingReveal.current && !selectionChanged) return
    const y = index * rowHeight
    const center = pendingReveal.current
    pendingReveal.current = false
    if (center || y < el.scrollTop || y + rowHeight > el.scrollTop + el.clientHeight) {
      const target =
        y - (center ? Math.floor(el.clientHeight / 2) : y < el.scrollTop ? 0 : el.clientHeight - rowHeight)
      // Programmatic reveal aligns to a full row; manual scrolling stays free.
      el.scrollTop = Math.max(0, Math.ceil(target / rowHeight) * rowHeight)
      setViewport((v) => ({ ...v, top: el.scrollTop }))
    }
  }, [index, id, reveal, descending, rowHeight, height, filtered])
  function go(i: number) {
    const row = items[Math.max(0, Math.min(items.length - 1, i))]
    if (row) choose(row.id)
  }
  const rowClass =
    'record structuredRecord' +
    (descriptor.keyFields.length > 1 ? ' compoundKey' : '') +
    (secondary ? ' hasSecondary' : '')
  return (
    <section
      className="panel dictionary structuredDictionary"
      aria-label={t('Список записей', 'Record list')}
    >
      <div className="toolbar">
        <Query
          id="list-query"
          value={query}
          onChange={setQuery}
          onSubmit={() => {
            if (items.length) {
              list.current?.focus()
              go(0)
            }
          }}
        />
        <button
          className="outline filterBtn"
          aria-label={t('Только изменённые', 'Only modified')}
          title={t('Только изменённые', 'Only modified')}
          aria-pressed={changedOnly}
          onClick={() => setChangedOnly(!changedOnly)}
        >
          <PencilLine />
          <span>{t('Изменённые', 'Modified')}</span>
        </button>
        <button className="add outline" onClick={add} aria-label={t('Добавить', 'Add')}>
          <Plus />
          <span>{t('Добавить', 'Add')}</span>
        </button>
      </div>
      <div className={rowClass + ' head'}>
        <button
          onClick={() => setDescending(!descending)}
          title={
            descriptor.keyFields.length > 1
              ? t('Сортировать по ID и уровню', 'Sort by ID and level')
              : t('Сортировать по ID', 'Sort by ID')
          }
        >
          ID {descending ? <ArrowDown /> : <ArrowUp />}
        </button>
        {descriptor.keyFields.slice(1).map((key) => (
          <span key={key} className="keyColumn">
            {t(...lookup(key).label)}
          </span>
        ))}
        <span className="structuredCell">
          {t(...lookup(descriptor.summaryField).label)}
          {filtered && (
            <small>
              {' '}
              · {items.length.toLocaleString()} / {rows.length.toLocaleString()}
            </small>
          )}
        </span>
        {secondary && <span className="structuredCell secondary">{t(...lookup(secondary).label)}</span>}
      </div>
      <div
        className="records"
        ref={list}
        role="listbox"
        aria-label={t('Записи', 'Records')}
        tabIndex={0}
        aria-activedescendant={index >= first && index < end ? 'row-' + id : undefined}
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop
          setViewport((v) => ({ ...v, top }))
        }}
        onKeyDown={(e) => {
          const moves: Record<string, number> = {
            ArrowDown: index + 1,
            ArrowUp: index < 0 ? 0 : index - 1,
            Home: 0,
            End: items.length - 1,
            PageDown: index + page,
            PageUp: index - page,
            Enter: Math.max(index, 0),
          }
          if (Object.hasOwn(moves, e.key)) {
            e.preventDefault()
            go(moves[e.key])
          }
        }}
      >
        <div style={{ height: items.length * rowHeight, position: 'relative' }}>
          <div
            className="structuredVisibleRows"
            style={{ transform: `translateY(${first * rowHeight}px)` }}
          >
            {items.slice(first, end).map((row, i) => {
              const summary = displayText(row.values[descriptor.summaryField])
              const sub = secondary ? displayText(row.values[secondary]) : ''
              return (
                <button
                  tabIndex={-1}
                  role="option"
                  aria-posinset={first + i + 1}
                  aria-setsize={items.length}
                  id={'row-' + row.id}
                  data-record-key={row.id}
                  key={row.id}
                  className={rowClass + ' row' + (modified.has(row.id) ? ' edited' : '')}
                  aria-selected={row.id === id}
                  title={row.id + ' · ' + summary + (sub ? ' · ' + sub : '')}
                  onClick={() => {
                    list.current?.focus({ preventScroll: true })
                    choose(row.id)
                  }}
                >
                  {descriptor.keyFields.map((key, index) => (
                    <span className={'keyColumn' + (!index ? ' mono' : ' levelColumn')} key={key}>
                      {Number(row.values[key])}
                    </span>
                  ))}
                  <span className={'structuredCell' + (summary ? '' : ' quiet')}>
                    {summary || t('Без текста', 'No text')}
                  </span>
                  {secondary && <span className="structuredCell secondary">{sub || '—'}</span>}
                </button>
              )
            })}
          </div>
        </div>
        {!items.length && (
          <div className="empty">
            {rows.length ? <SearchX /> : <ListPlus />}
            <h3>{rows.length ? t('Совпадений нет', 'No results') : t('Нет записей', 'No records')}</h3>
            <button className="outline" onClick={rows.length ? clear : add}>
              {rows.length ? t('Очистить фильтры', 'Reset filters') : t('Добавить запись', 'Add record')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

// HTML textarea normalizes CR and CRLF to LF. Preserve untouched line endings
// and use the original style for inserted line breaks, including mixed data.
function keepLineEndings(previous: string, value: string) {
  if (!previous.includes('\r')) return value
  const normalized = previous.replace(/\r\n?/g, '\n')
  if (value === normalized) return previous
  let start = 0
  while (start < normalized.length && start < value.length && normalized[start] === value[start]) start++
  let end = 0
  while (
    end < normalized.length - start &&
    end < value.length - start &&
    normalized[normalized.length - end - 1] === value[value.length - end - 1]
  )
    end++
  const offset = (index: number) => {
    let source = 0
    for (let i = 0; i < index; i++, source++)
      if (previous[source] === '\r' && previous[source + 1] === '\n') source++
    return source
  }
  const eol = previous.match(/\r\n|\r|\n/)?.[0] ?? '\n'
  return (
    previous.slice(0, offset(start)) +
    value.slice(start, value.length - end).replace(/\n/g, eol) +
    previous.slice(offset(normalized.length - end))
  )
}

const escapeNul = (text: string) => text.replace(/\\/g, '\\\\').replace(/\0/g, '\\0')
function unescapeNul(value: string) {
  let text = ''
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] !== '\\') continue
    text += value.slice(start, i)
    const next = value[++i]
    if (next === '0') text += '\0'
    else if (next === '\\') text += '\\'
    else return null
    start = i + 1
  }
  return text + value.slice(start)
}

function StructuredText({
  label,
  value,
  max,
  multiline,
  onChange,
  badge,
}: {
  label: string
  value: string
  max: number
  multiline: boolean
  onChange: (text: string) => void
  badge?: string
}) {
  const t = useT()
  const [escape, setEscape] = useState(value.includes('\0'))
  const escaped = value.includes('\0') || escape
  const [local, setLocal] = useState<{ base: string; escaped: boolean; draft: string; error: string }>()
  const localActive = local?.base === value && local.escaped === escaped
  const shown = localActive ? local.draft : escaped ? escapeNul(value) : value
  const error = localActive ? local.error : ''
  return (
    <div className="structuredTextField">
      <div className="structuredFieldHead">
        <span>{label}</span>
        <div className="structuredFieldTools">
          {badge && <code>{badge}</code>}
          <HintButton
            label={t('Экранировать управляющие символы', 'Escape control characters') + ': ' + label}
            aria-pressed={escaped}
            disabled={value.includes('\0')}
            onClick={() => {
              setLocal(undefined)
              setEscape(!escape)
            }}
          >
            <Code2 />
          </HintButton>
        </div>
      </div>
      <textarea
        className={'messageInput structuredTextValue' + (multiline ? ' multiline' : '')}
        aria-label={label}
        aria-invalid={!!error}
        spellCheck={false}
        maxLength={escaped ? max * 2 : max}
        value={shown}
        placeholder={t('Без текста', 'No text')}
        onBlur={() => setLocal(undefined)}
        onChange={(e) => {
          const draft = e.target.value
          const decoded = escaped ? unescapeNul(draft) : draft
          let error = ''
          if (decoded === null)
            error = t(
              'Для нуля используйте \\0, для обратной черты — \\\\.',
              'Use \\0 for NUL and \\\\ for a literal backslash.',
            )
          const text = decoded === null ? null : keepLineEndings(value, decoded)
          if (text !== null && (text.length > max || /[\uD800-\uDFFF]/u.test(text)))
            error = t(
              'Недопустимый символ или слишком длинная строка.',
              'Invalid character or string too long.',
            )
          setLocal({ base: value, escaped, draft, error })
          if (!error && text !== null && text !== value) {
            if (text.includes('\0')) setEscape(true)
            onChange(text)
          }
        }}
      />
      {escaped && (
        <p className="structuredHint">
          {t('Кодировка управляющих символов:', 'Escaped control characters:')} <code>\0</code> · NUL,{' '}
          <code>\\</code> · {t('обратная черта', 'backslash')}
        </p>
      )}
      {error && (
        <p className="structuredInvalid" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function AscfField({
  label,
  value,
  multiline,
  update,
}: {
  label: string
  value: AscfValue
  multiline: boolean
  update: (value: StructuredValue, separate?: boolean) => void
}) {
  const t = useT()
  const modeName = value.mode === 'a' ? 'Latin-1' : 'UTF-16LE'
  return (
    <>
      <StructuredText
        label={label}
        value={value.text}
        max={MAX_TEXT}
        multiline={multiline}
        onChange={(text) =>
          update({
            ...value,
            text,
            mode: value.mode === 'a' && !latin(text) ? 'u' : value.mode,
            terminated: value.terminated || (!value.text && !!text) || text.endsWith('\0'),
          })
        }
      />
      <details className="structuredCodec">
        <summary>
          <ChevronDown />
          <code>ASCF · {value.mode}</code>
          <span>{modeName}</span>
          <span className={value.terminated ? 'structuredTerm' : 'structuredTerm absent'}>
            {value.terminated ? 'NUL' : t('Без NUL', 'No NUL')}
          </span>
          <small>
            {(value.text.length + Number(value.terminated)) * (value.mode === 'u' ? 2 : 1)} {t('Б', 'B')}
          </small>
        </summary>
        <div className="structuredCodecBody">
          <div
            className="structuredCodecModes"
            role="group"
            aria-label={t('Кодировка', 'Encoding') + ': ' + label}
          >
            <button
              type="button"
              disabled={!latin(value.text)}
              aria-pressed={value.mode === 'a'}
              onClick={() => update({ ...value, mode: 'a' }, true)}
            >
              Latin-1 <small>a</small>
            </button>
            <button
              type="button"
              aria-pressed={value.mode === 'u'}
              onClick={() => update({ ...value, mode: 'u' }, true)}
            >
              UTF-16LE <small>u</small>
            </button>
          </div>
          <label className="structuredCheckbox">
            <input
              type="checkbox"
              checked={value.terminated}
              disabled={value.text.endsWith('\0')}
              onChange={(e) => update({ ...value, terminated: e.target.checked }, true)}
            />
            {t('Завершающий NUL', 'Trailing NUL')}
          </label>
          {!latin(value.text) && (
            <p className="structuredHint">
              {t('Этот текст требует UTF-16LE.', 'This text requires UTF-16LE.')}
            </p>
          )}
          {value.text.endsWith('\0') && (
            <p className="structuredHint">
              {t(
                'Терминатор обязателен, чтобы сохранить последний NUL внутри текста.',
                'The terminator is required to preserve the final NUL inside the text.',
              )}
            </p>
          )}
        </div>
      </details>
    </>
  )
}

function IntegerField({
  label,
  value,
  min,
  max,
  update,
  hex = false,
}: {
  label: string
  value: number
  min: number
  max: number
  update: (value: number) => void
  hex?: boolean
}) {
  const t = useT()
  const [local, setLocal] = useState<{ base: number; text: string; invalid: boolean }>()
  const localActive = local?.base === value
  return (
    <label className="field structuredInteger">
      <span>{label}</span>
      <input
        aria-label={label}
        aria-invalid={!!(localActive && local.invalid)}
        type="text"
        inputMode={hex ? 'text' : 'numeric'}
        maxLength={hex ? 2 : String(min < 0 ? min : max).length}
        value={localActive ? local.text : hex ? value.toString(16).padStart(2, '0').toUpperCase() : value}
        onBlur={() => setLocal(undefined)}
        onChange={(e) => {
          const text = e.target.value
          const integer = hex ? /^[0-9a-f]{1,2}$/i.test(text) : /^-?\d+$/.test(text)
          const next = Number.parseInt(text, hex ? 16 : 10)
          const invalid = !integer || next < min || next > max || (!hex && min >= 0 && text.startsWith('-'))
          setLocal({ base: invalid ? value : next, text, invalid })
          if (!invalid && value !== next) update(next)
        }}
      />
      {localActive && local.invalid && (
        <small className="structuredInvalid">
          {t('Диапазон', 'Range')}: {min}…{max}
        </small>
      )}
    </label>
  )
}

function RgbField({
  label,
  value,
  update,
}: {
  label: string
  value: number[]
  update: (value: number[], separate?: boolean) => void
}) {
  const t = useT()
  const hex = '#' + value.map((v) => v.toString(16).padStart(2, '0')).join('')
  const [draft, setDraft] = useState<{ base: string; value: string }>()
  const shown = draft?.base === hex ? draft.value : hex.toUpperCase()
  const valid = /^#[0-9a-f]{6}$/i.test(shown)
  const parse = (s: string) => [1, 3, 5].map((offset) => Number.parseInt(s.slice(offset, offset + 2), 16))
  return (
    <div className="structuredRgb">
      <span>{label}</span>
      <div className="structuredRgbControls">
        <label className="structuredRgbPicker" style={{ '--selected-rgb': hex } as CSSProperties}>
          <span>{hex.toUpperCase()}</span>
          <ChevronDown />
          <input
            type="color"
            aria-label={t('Палитра RGB', 'RGB palette')}
            value={hex}
            onChange={(e) => update(parse(e.target.value))}
          />
        </label>
        <input
          type="text"
          className="structuredHex"
          aria-label={t('Цвет RGB в HEX', 'RGB hex color')}
          aria-invalid={!valid}
          value={shown}
          maxLength={7}
          onBlur={() => setDraft(undefined)}
          onChange={(e) => {
            const next = e.target.value
            setDraft({ base: hex, value: next })
            if (/^#[0-9a-f]{6}$/i.test(next)) update(parse(next))
          }}
        />
      </div>
      <div className="structuredRgbValues">
        <span>R · {value[0]}</span>
        <span>G · {value[1]}</span>
        <span>B · {value[2]}</span>
      </div>
    </div>
  )
}

function BytesField({
  label,
  value,
  update,
}: {
  label: string
  value: number[]
  update: (value: number[]) => void
}) {
  const t = useT()
  return (
    <div className="structuredBytes">
      <span>
        {label}{' '}
        <small>
          {value.length} {t('Б', 'B')} · HEX
        </small>
      </span>
      <div className="structuredBytesGrid">
        {value.map((byte, i) => (
          <IntegerField
            key={i}
            label={String(i)}
            value={byte}
            min={0}
            max={255}
            hex
            update={(next) => update(value.map((b, n) => (n === i ? next : b)))}
          />
        ))}
      </div>
    </div>
  )
}

const ARRAY_WINDOW = 24
function UnicodeList({
  label,
  values,
  update,
}: {
  label: string
  values: string[]
  update: (values: string[], separate?: boolean) => void
}) {
  const t = useT()
  const [offset, setOffset] = useState(0)
  const start = Math.min(offset, Math.floor(Math.max(0, values.length - 1) / ARRAY_WINDOW) * ARRAY_WINDOW)
  return (
    <div className="structuredArray">
      <div className="structuredArrayHead">
        <span>
          {label} <small>{values.length}</small>
        </span>
        <button
          className="outline"
          type="button"
          disabled={values.length >= MAX_STRUCTURED_LIST}
          onClick={() => {
            setOffset(Math.floor(values.length / ARRAY_WINDOW) * ARRAY_WINDOW)
            update([...values, ''], true)
          }}
        >
          <Plus /> {t('Элемент', 'Entry')}
        </button>
      </div>
      {values.length === 0 && <p className="structuredHint">{t('Нет элементов.', 'No entries.')}</p>}
      <div className="structuredArrayItems">
        {values.slice(start, start + ARRAY_WINDOW).map((value, i) => {
          const index = start + i
          return (
            <div className="structuredArrayRow" key={index}>
              <StructuredText
                label={t('Элемент ', 'Entry ') + (index + 1)}
                value={value}
                max={MAX_UNICODE_TEXT}
                multiline={false}
                badge="UTF-16LE"
                onChange={(next) => update(values.map((v, n) => (n === index ? next : v)))}
              />
              <HintButton
                label={t('Удалить элемент ', 'Remove entry ') + (index + 1)}
                className="dangerIcon"
                onClick={() =>
                  update(
                    values.filter((_, n) => n !== index),
                    true,
                  )
                }
              >
                <Trash2 />
              </HintButton>
            </div>
          )
        })}
      </div>
      {values.length > ARRAY_WINDOW && (
        <div className="structuredArrayPager">
          <HintButton
            label={t('Предыдущие элементы', 'Previous entries')}
            disabled={start === 0}
            onClick={() => setOffset(Math.max(0, start - ARRAY_WINDOW))}
          >
            <ChevronLeft />
          </HintButton>
          <span>
            {start + 1}–{Math.min(values.length, start + ARRAY_WINDOW)} / {values.length}
          </span>
          <HintButton
            label={t('Следующие элементы', 'Next entries')}
            disabled={start + ARRAY_WINDOW >= values.length}
            onClick={() => setOffset(start + ARRAY_WINDOW)}
          >
            <ChevronRight />
          </HintButton>
        </div>
      )}
    </div>
  )
}

function FieldControl({
  field,
  value,
  update,
}: {
  field: StructuredField
  value: StructuredValue
  update: (value: StructuredValue, separate?: boolean) => void
}) {
  const t = useT()
  const label = t(...field.label)
  const multiline = field.multiline ?? /desc|tip/.test(field.key)
  let content
  switch (field.kind) {
    case 'ascf':
      content = <AscfField label={label} value={value as AscfValue} multiline={multiline} update={update} />
      break
    case 'unicode':
      content = (
        <StructuredText
          label={label}
          value={value as string}
          max={MAX_UNICODE_TEXT}
          multiline={multiline}
          badge="UTF-16LE"
          onChange={update}
        />
      )
      break
    case 'rgb':
      content = <RgbField label={label} value={value as number[]} update={update} />
      break
    case 'bytes':
      content = <BytesField label={label} value={value as number[]} update={update} />
      break
    case 'unicodeList':
      content = <UnicodeList label={label} values={value as string[]} update={update} />
      break
    case 'byte':
    case 'uint':
    case 'int':
      content = (
        <IntegerField
          label={label}
          value={value as number}
          min={field.kind === 'int' ? -2147483648 : 0}
          max={field.kind === 'byte' ? 255 : field.kind === 'int' ? 2147483647 : 4294967295}
          update={update}
        />
      )
      break
  }
  return (
    <div className={'structuredField ' + field.kind} data-field={field.key}>
      {content}
    </div>
  )
}

function StructuredInspector({
  profile,
  row,
  modified,
  original,
  update,
  reset,
  duplicate,
  remove,
  back,
}: Props & { row: StructuredRow }) {
  const t = useT()
  const descriptor = getStructuredProfile(profile)
  const [tab, setTab] = useState<Tab>('basic')
  const mainFields = descriptor.fields.filter((f) => !descriptor.keyFields.includes(f.key))
  const tabs: { key: Tab; label: string }[] = [
    { key: 'basic', label: t('Основное', 'General') },
    { key: 'set', label: t('Комплект', 'Set') },
    { key: 'enchant', label: t('Заточка', 'Enchant bonus') },
    { key: 'advanced', label: t('Параметры', 'Parameters') },
  ]
  const visibleTabs = tabs.filter(({ key }) => mainFields.some((f) => fieldTab(f) === key))
  const activeTab = visibleTabs.some((b) => b.key === tab) ? tab : visibleTabs[0]?.key
  const fields = mainFields.filter((f) => fieldTab(f) === activeTab)
  const changed = modified.has(row.id)
  return (
    <section className="panel inspector structuredInspector" aria-label={t('Редактирование', 'Editing')}>
      <div className="panelHead">
        <HintButton className="back" label={t('К списку', 'Back to list')} onClick={back}>
          <ArrowLeft />
        </HintButton>
        <h2>{t('Запись', 'Record')}</h2>
        <span className="tag idTag">#{row.id}</span>
        {changed && <span className="structuredEdited">{t('Изменено', 'Modified')}</span>}
        <div className="spacer" />
        <HintButton
          label={t('Восстановить исходную запись', 'Restore original record')}
          disabled={!original || !changed}
          onClick={reset}
        >
          <RotateCcw />
        </HintButton>
        <HintButton label={t('Дублировать', 'Duplicate')} onClick={duplicate}>
          <Copy />
        </HintButton>
        <HintButton className="dangerIcon" label={t('Удалить', 'Delete')} onClick={remove}>
          <Trash2 />
        </HintButton>
      </div>
      <div className="structuredIdentity">
        <span>{t(...descriptor.label)}</span>
        <div className="structuredIdentityKeys">
          {descriptor.keyFields.map((key) => (
            <span key={key} title={t('Ключ записи не меняется', 'Record key is fixed')}>
              <small>{t(...descriptor.fields.find((f) => f.key === key)!.label)}</small>
              <b>{Number(row.values[key])}</b>
            </span>
          ))}
        </div>
      </div>
      {visibleTabs.length > 1 && (
        <div className="tabs structuredTabs" role="group" aria-label={t('Поля записи', 'Record fields')}>
          {visibleTabs.map((b) => (
            <button
              key={b.key}
              type="button"
              aria-pressed={activeTab === b.key}
              onClick={() => setTab(b.key)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
      <div className="editorScroll">
        <div className="structuredFields">
          {activeTab === 'advanced' && (
            <p className="structuredAdvancedHint">
              {t(
                'Исходные значения служебных полей. Неизвестные коды сохраняются без изменений.',
                'Original service-field values. Unknown codes are preserved as stored.',
              )}
            </p>
          )}
          {activeTab === 'set' && (
            <p className="structuredAdvancedHint">
              {t(
                'Строки набора сохраняются буквально; количество элементов вычисляется из списка. Служебные счётчики — отдельные значения.',
                'Set strings are kept verbatim; entry counts follow the list. Service counters are independent values.',
              )}
            </p>
          )}
          {fields.map((field) => (
            <FieldControl
              key={row.id + ':' + field.key}
              field={field}
              value={row.values[field.key]}
              update={(value, separate) => update({ [field.key]: value }, separate)}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

export function StructuredEditor(props: Props) {
  const t = useT()
  const row = useMemo(() => props.rows.find((row) => row.id === props.id), [props.rows, props.id])
  return (
    <>
      <StructuredDictionary {...props} />
      {row ? (
        <StructuredInspector {...props} row={row} />
      ) : (
        <div className="panel inspector empty">
          <ListPlus />
          <button className="outline" onClick={props.add}>
            {t('Добавить запись', 'Add record')}
          </button>
        </div>
      )}
    </>
  )
}
