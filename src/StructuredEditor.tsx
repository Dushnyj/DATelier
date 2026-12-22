import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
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
  hasFixedStructuredRows,
  structuredGroupLabels,
  type StructuredGroup,
  type StructuredField,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import {
  MAX_STRUCTURED_LIST,
  MAX_STRUCTURED_INT_LIST,
  floatFromBits,
  floatToBits,
  formatFloat32,
  structuredKey,
  structuredText,
  structuredFieldText,
  structuredFieldEnabled,
  cloneStructuredValue,
  initialStructuredValue,
  type Float32Value,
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

type Tab = Exclude<StructuredGroup, 'description' | 'coordinates'>
function fieldTab(field: StructuredField): Tab {
  return field.group === 'description' || field.group === 'coordinates' ? 'basic' : field.group
}

function textValue(value: StructuredValue | undefined): string {
  return Array.isArray(value) ? value.map((v) => structuredText(v)).join(' · ') : structuredText(value)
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
  const columnLabel = (key: string) => t(...(lookup(key).columnLabel ?? lookup(key).label))
  const secondary = descriptor.secondaryField
  const listKeys = descriptor.listKeyFields ?? descriptor.keyFields
  const aliasKey = descriptor.keyFields.some((key) => descriptor.editableKeyFields?.includes(key))
  const keyAsSummary =
    listKeys.length === 1 &&
    listKeys[0] === descriptor.summaryField &&
    ['ascf', 'unicode'].includes(lookup(listKeys[0]).kind)
  const [query, setQuery] = useState('')
  const [changedOnly, setChangedOnly] = useState(false)
  const [descending, setDescending] = useState(false)
  const sorted = useMemo(() => {
    const keys = [...new Set([...listKeys, ...descriptor.keyFields])]
    const compare = (a: StructuredRow, b: StructuredRow) => {
      for (const key of keys) {
        const va = a.values[key]
        const vb = b.values[key]
        let delta
        if (typeof va === 'number' && typeof vb === 'number') delta = va - vb
        else {
          const x = textValue(va)
          const y = textValue(vb)
          delta = x < y ? -1 : x > y ? 1 : 0
        }
        if (delta) return descending ? -delta : delta
      }
      return 0
    }
    // The originals are usually already in key order. Preserve that linear path
    // while typing; only sort a copy when the order actually differs.
    if (rows.every((row, i) => !i || compare(rows[i - 1], row) <= 0)) return rows
    return [...rows].sort(compare)
  }, [rows, descriptor, listKeys, descending])
  // Only a changed record needs its normalized search text rebuilt. This matters
  // for SkillName's 73k rows with long descriptions; search remains independent
  // of the current selection and works over the entire collection.
  const textIndex = useRef(new WeakMap<StructuredRow, string>())
  const items = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    const search = aliasKey && needle.startsWith('/') ? needle.slice(1) : needle
    const compound = listKeys.length > 1 && /^-?\d+(?:\s*[:/ ]\s*-?\d+)+$/.test(search)
    const keyParts = compound
      ? search.split(/\s*[:/]\s*|\s+/).map((part) => String(Number(part)))
      : undefined
    if (!search && !changedOnly) return sorted
    return sorted.filter((row) => {
      if (changedOnly && !modified.has(row.id)) return false
      if (!search) return true
      if (keyParts)
        return (
          keyParts.length <= listKeys.length &&
          keyParts.every((part, i) => textValue(row.values[listKeys[i]]) === part)
        )
      if (
        listKeys.some((key, index) => {
          const value = row.values[key]
          // A primary key supports prefix/substring searches. Related numeric
          // identifiers (NPC ID, level, ordinal) should also be searchable, but
          // exact matches avoid flooding results for common small integers.
          return index > 0 && typeof value === 'number'
            ? /^\d+$/.test(search) && value === Number(search)
            : textValue(value).toLocaleLowerCase().includes(search)
        })
      )
        return true
      if (
        secondary &&
        typeof row.values[secondary] === 'number' &&
        /^\d+$/.test(search) &&
        row.values[secondary] === Number(search)
      )
        return true
      if (!aliasKey && row.id.includes(search)) return true
      let text = textIndex.current.get(row)
      if (text === undefined) {
        text = descriptor.fields
          .filter(
            (f) =>
              f.kind === 'ascf' ||
              f.kind === 'unicode' ||
              f.kind === 'unicodeList' ||
              f.kind === 'tupleList',
          )
          .map((f) => textValue(row.values[f.key]))
          .join('\n')
          .toLocaleLowerCase()
        textIndex.current.set(row, text)
      }
      return text.includes(search)
    })
  }, [sorted, changedOnly, modified, query, descriptor, listKeys, aliasKey, secondary])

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
    (listKeys.length > 1 ? ' compoundKey' : '') +
    (listKeys.length > 3 ? ' wideKey' : '') +
    (keyAsSummary ? ' textKeySummary' : '') +
    (secondary ? ' hasSecondary' : '')
  return (
    <section
      className="panel dictionary structuredDictionary"
      aria-label={t('Список записей', 'Record list')}
      style={
        {
          '--structured-extra-keys': Math.max(0, listKeys.length - 1),
          '--structured-key-count': Math.max(1, listKeys.length),
        } as CSSProperties
      }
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
        {!hasFixedStructuredRows(profile) && (
          <button className="add outline" onClick={add} aria-label={t('Добавить', 'Add')}>
            <Plus />
            <span>{t('Добавить', 'Add')}</span>
          </button>
        )}
      </div>
      <div className={rowClass + ' head'}>
        <button
          onClick={() => setDescending(!descending)}
          title={
            descriptor.singleRecord
              ? t('Документ', 'Document')
              : listKeys.length > 1
                ? t('Сортировать по полям', 'Sort by fields') +
                  ': ' +
                  listKeys.map((key) => t(...lookup(key).label)).join(', ')
                : t('Сортировать по полю', 'Sort by field') +
                  ': ' +
                  (listKeys[0] ? t(...lookup(listKeys[0]).label) : '')
          }
        >
          {descriptor.singleRecord ? t('Документ', 'Document') : columnLabel(listKeys[0])}{' '}
          {descending ? <ArrowDown /> : <ArrowUp />}
          {keyAsSummary && filtered && (
            <small>
              {' '}
              · {items.length.toLocaleString()} / {rows.length.toLocaleString()}
            </small>
          )}
        </button>
        {listKeys.slice(1).map((key) => (
          <span key={key} className="keyColumn" title={t(...lookup(key).label)}>
            {columnLabel(key)}
          </span>
        ))}
        {!keyAsSummary && (
          <span className="structuredCell" title={t(...lookup(descriptor.summaryField).label)}>
            {columnLabel(descriptor.summaryField)}
            {filtered && (
              <small>
                {' '}
                · {items.length.toLocaleString()} / {rows.length.toLocaleString()}
              </small>
            )}
          </span>
        )}
        {secondary && (
          <span className="structuredCell secondary" title={t(...lookup(secondary).label)}>
            {columnLabel(secondary)}
          </span>
        )}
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
              const summary = displayText(
                structuredFieldText(lookup(descriptor.summaryField), row.values[descriptor.summaryField]),
              )
              const sub = secondary
                ? displayText(structuredFieldText(lookup(secondary), row.values[secondary]))
                : ''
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
                  title={
                    listKeys.map((key) => displayText(row.values[key])).join(' · ') +
                    ' · ' +
                    summary +
                    (sub ? ' · ' + sub : '')
                  }
                  onClick={() => {
                    list.current?.focus({ preventScroll: true })
                    choose(row.id)
                  }}
                >
                  {descriptor.singleRecord && (
                    <span className="keyColumn">{descriptor.id.toUpperCase()}</span>
                  )}
                  {listKeys.map((key, index) => (
                    <span className={'keyColumn' + (!index ? ' mono' : ' levelColumn')} key={key}>
                      {displayText(row.values[key])}
                    </span>
                  ))}
                  {!keyAsSummary && (
                    <span className={'structuredCell' + (summary ? '' : ' quiet')}>
                      {summary || t('Без текста', 'No text')}
                    </span>
                  )}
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

function AliasText({
  label,
  value,
  validate,
  commit,
}: {
  label: string
  value: string
  validate: (text: string) => string | undefined
  commit: (text: string) => void
}) {
  const t = useT()
  const [local, setLocal] = useState<{ base: string; text: string }>()
  const draft = local?.base === value ? local.text : value
  const changed = draft !== value
  const error = changed ? validate(draft) : undefined
  function apply() {
    if (changed && !error) {
      commit(draft)
      setLocal(undefined)
    }
  }
  return (
    <div className="structuredTextField structuredAliasText">
      <div className="structuredFieldHead">
        <span>{label}</span>
        <code>{t('Ключ записи', 'Record key')}</code>
      </div>
      <textarea
        className="messageInput structuredTextValue"
        aria-label={label}
        aria-invalid={!!error}
        spellCheck={false}
        maxLength={MAX_TEXT}
        value={draft}
        rows={1}
        onChange={(e) => setLocal({ base: value, text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            apply()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setLocal(undefined)
          }
        }}
      />
      <div className="structuredAliasActions">
        {changed ? (
          <>
            <span className="structuredHint">{t('Имя ещё не применено', 'Name not applied yet')}</span>
            <button type="button" className="outline" onClick={() => setLocal(undefined)}>
              {t('Отмена', 'Cancel')}
            </button>
            <button type="button" className="primary" disabled={!!error} onClick={apply}>
              {t('Применить имя', 'Apply name')}
            </button>
          </>
        ) : (
          <p className="structuredHint">
            {t(
              'Имя команды — ключ записи. Переименование применяется целиком; прежнее имя возвращается через отмену.',
              'The command name identifies the record. A rename is applied as one edit; Undo restores the previous name.',
            )}
          </p>
        )}
      </div>
      {error && (
        <p className="structuredInvalid" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function ascfText(value: AscfValue, text: string): AscfValue {
  return {
    ...value,
    text,
    mode: value.mode === 'a' && !latin(text) ? 'u' : value.mode,
    terminated: value.terminated || (!value.text && !!text) || text.endsWith('\0'),
  }
}

function AscfField({
  label,
  value,
  multiline,
  update,
  validateRename,
}: {
  label: string
  value: AscfValue
  multiline: boolean
  update: (value: StructuredValue, separate?: boolean) => void
  validateRename?: (text: string) => string | undefined
}) {
  const t = useT()
  const modeName = value.mode === 'a' ? 'Latin-1' : 'UTF-16LE'
  return (
    <>
      {validateRename ? (
        <AliasText
          label={label}
          value={value.text}
          validate={validateRename}
          commit={(text) => update(ascfText(value, text), true)}
        />
      ) : (
        <StructuredText
          label={label}
          value={value.text}
          max={MAX_TEXT}
          multiline={multiline}
          onChange={(text) => update(ascfText(value, text))}
        />
      )}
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
        inputMode={hex || min < 0 ? 'text' : 'numeric'}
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

function floatHex(bits: number) {
  return bits.toString(16).padStart(8, '0').toUpperCase()
}

function parseFloatDraft(text: string, kind: 'decimal' | 'hex', base: number): number | undefined {
  const trimmed = text.trim()
  if (kind === 'hex') {
    if (!/^(?:0x)?[0-9a-f]{8}$/i.test(trimmed)) return undefined
    return Number.parseInt(trimmed.replace(/^0x/i, ''), 16)
  }
  const normalized = trimmed.replace(',', '.')
  if (/^NaN$/i.test(normalized)) {
    // Decimal NaN cannot represent a payload. Re-entering NaN must not
    // canonicalize the payload of an already stored NaN.
    return Number.isNaN(floatFromBits(base)) ? base : floatToBits(Number.NaN)
  }
  if (/^[+-]?Infinity$/i.test(normalized))
    return floatToBits(normalized.startsWith('-') ? -Infinity : Infinity)
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) return undefined
  const number = Number(normalized)
  if (!Number.isFinite(number)) return undefined
  const bits = floatToBits(number)
  // Decimal overflow is invalid, rather than silently replaced by infinity.
  return Number.isFinite(floatFromBits(bits)) ? bits : undefined
}

function FloatField({
  label,
  value,
  update,
}: {
  label: string
  value: Float32Value
  update: (value: Float32Value, separate?: boolean) => void
}) {
  const t = useT()
  const [local, setLocal] = useState<{ base: number; kind: 'decimal' | 'hex'; text: string }>()
  const draft = local?.base === value.bits ? local : undefined
  const bits = draft ? parseFloatDraft(draft.text, draft.kind, value.bits) : value.bits
  const invalid = !!draft && bits === undefined
  function commit(kind: 'decimal' | 'hex') {
    if (draft?.kind !== kind) return
    if (bits !== undefined && bits !== value.bits) update({ bits }, true)
    setLocal(undefined)
  }
  function input(kind: 'decimal' | 'hex', inputLabel: string, original: string) {
    return (
      <input
        className={kind === 'hex' ? 'structuredFloatHex' : 'structuredFloatDecimal'}
        aria-label={inputLabel}
        aria-invalid={!!(draft?.kind === kind && invalid)}
        inputMode="text"
        type="text"
        spellCheck={false}
        autoComplete="off"
        value={draft?.kind === kind ? draft.text : original}
        onChange={(e) => setLocal({ base: value.bits, kind, text: e.target.value })}
        onBlur={() => {
          // Invalid draft remains visible until Escape or blur. It never
          // enters record history; valid edits commit once at their boundary.
          if (draft?.kind === kind && invalid) setLocal(undefined)
          else commit(kind)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (!invalid) commit(kind)
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setLocal(undefined)
          }
        }}
      />
    )
  }
  return (
    <div className="structuredFloat">
      <label className="field">
        {label}
        {input('decimal', label, formatFloat32(value))}
      </label>
      <label className="structuredFloatRaw">
        <span>HEX</span>
        {input('hex', label + ' · HEX', floatHex(value.bits))}
      </label>
      {invalid && (
        <p className="structuredInvalid" role="alert">
          {draft?.kind === 'hex'
            ? t('Нужно 8 HEX-цифр.', 'Use 8 HEX digits.')
            : t('Неверное значение FLOAT32.', 'Invalid FLOAT32 value.')}
        </p>
      )}
      {!invalid && draft && bits !== undefined && bits !== value.bits && (
        <p className="structuredHint structuredFloatPreview">
          {t('Будет записано:', 'Stored on apply:')} <code>{formatFloat32({ bits })}</code> ·{' '}
          <code>{floatHex(bits)}</code>
        </p>
      )}
    </div>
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
function StructuredArray<T extends StructuredValue>({
  label,
  values,
  update,
  initial,
  max,
  renderEntry,
  hint,
  fixed = false,
}: {
  label: string
  values: T[]
  update: (values: T[], separate?: boolean) => void
  initial: T
  max: number
  renderEntry: (label: string, value: T, update: (value: T) => void) => ReactNode
  hint?: string
  fixed?: boolean
}) {
  const t = useT()
  const [offset, setOffset] = useState(0)
  const start = Math.min(offset, Math.floor(Math.max(0, values.length - 1) / ARRAY_WINDOW) * ARRAY_WINDOW)
  return (
    <div className={'structuredArray' + (fixed ? ' fixedArray' : '')} data-count={values.length}>
      <div className="structuredArrayHead">
        <span>
          {label} <small>{values.length}</small>
        </span>
        {!fixed && (
          <button
            className="outline"
            type="button"
            disabled={values.length >= max}
            onClick={() => {
              setOffset(Math.floor(values.length / ARRAY_WINDOW) * ARRAY_WINDOW)
              update([...values, cloneStructuredValue(initial) as T], true)
            }}
          >
            <Plus /> {t('Элемент', 'Entry')}
          </button>
        )}
      </div>
      {hint && <p className="structuredHint">{hint}</p>}
      {values.length === 0 && <p className="structuredHint">{t('Нет элементов.', 'No entries.')}</p>}
      <div className="structuredArrayItems">
        {values.slice(start, start + ARRAY_WINDOW).map((value, i) => {
          const index = start + i
          return (
            <div className="structuredArrayRow" data-entry-index={index} key={index}>
              {renderEntry(t('Элемент ', 'Entry ') + (index + 1), value, (next) =>
                update(values.map((v, n) => (n === index ? next : v))),
              )}
              {!fixed && (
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
              )}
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
  validateRename,
}: {
  field: StructuredField
  value: StructuredValue
  update: (value: StructuredValue, separate?: boolean) => void
  validateRename?: (text: string) => string | undefined
}) {
  const t = useT()
  const label = t(...field.label)
  const multiline = field.multiline ?? /desc|tip/.test(field.key)
  let content
  switch (field.kind) {
    case 'ascf':
      content = (
        <AscfField
          label={label}
          value={value as AscfValue}
          multiline={multiline}
          update={update}
          validateRename={validateRename}
        />
      )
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
      content =
        field.length! > 32 ? (
          <StructuredArray
            label={label}
            values={value as number[]}
            update={update}
            initial={0}
            fixed
            max={field.length!}
            hint={t('Фиксированные байты (0–255).', 'Fixed bytes (0–255).')}
            renderEntry={(entryLabel, entry, edit) => (
              <IntegerField label={entryLabel} value={entry} min={0} max={255} update={edit} />
            )}
          />
        ) : (
          <BytesField label={label} value={value as number[]} update={update} />
        )
      break
    case 'unicodeList':
      content = (
        <StructuredArray
          label={label}
          values={value as string[]}
          update={update}
          initial=""
          fixed={field.length !== undefined}
          max={field.count === 'byte' ? 255 : MAX_STRUCTURED_LIST}
          hint={
            field.length !== undefined
              ? t('Фиксированная длина: ', 'Fixed length: ') + field.length
              : undefined
          }
          renderEntry={(entryLabel, entry, edit) => (
            <StructuredText
              label={entryLabel}
              value={entry}
              max={MAX_UNICODE_TEXT}
              multiline={false}
              badge="UTF-16LE"
              onChange={edit}
            />
          )}
        />
      )
      break
    case 'intList':
    case 'uintList':
    case 'byteList':
    case 'floatList': {
      const fixed = field.length !== undefined
      const encoding =
        field.kind === 'intList'
          ? 'INT32'
          : field.kind === 'floatList'
            ? 'FLOAT32'
            : field.kind === 'byteList'
              ? 'BYTE'
              : 'UINT32'
      content = (
        <StructuredArray
          label={label}
          values={value as number[]}
          update={update}
          initial={0}
          fixed={fixed}
          max={field.count === 'byte' ? 255 : MAX_STRUCTURED_INT_LIST}
          hint={
            encoding +
            ' · ' +
            (fixed
              ? t('фиксированная длина: ', 'fixed length: ') + field.length
              : t('количество записывается автоматически.', 'count is written automatically.'))
          }
          renderEntry={(entryLabel, entry, edit) =>
            field.kind === 'floatList' ? (
              <FloatField label={entryLabel} value={{ bits: entry }} update={(next) => edit(next.bits)} />
            ) : (
              <IntegerField
                label={entryLabel}
                value={entry}
                min={field.kind === 'intList' ? -2147483648 : 0}
                max={field.kind === 'intList' ? 2147483647 : field.kind === 'byteList' ? 255 : 4294967295}
                update={edit}
              />
            )
          }
        />
      )
      break
    }
    case 'tupleList':
      content = (
        <StructuredArray
          label={label}
          values={value as StructuredValue[][]}
          update={update}
          initial={field.items!.map(initialStructuredValue)}
          fixed={field.length !== undefined}
          max={field.count === 'byte' ? 255 : MAX_STRUCTURED_LIST}
          hint={t(
            'Поля каждой записи; счётчик сохраняется автоматически.',
            'Typed entry fields; count is stored automatically.',
          )}
          renderEntry={(entryLabel, entry, edit) => (
            <fieldset className="structuredTuple">
              <legend>{entryLabel}</legend>
              {field.items!.map((member, index) => (
                <FieldControl
                  key={member.key}
                  field={member}
                  value={entry[index]}
                  update={(next) => edit(entry.map((v, i) => (i === index ? next : v)))}
                />
              ))}
            </fieldset>
          )}
        />
      )
      break
    case 'float':
      content = <FloatField label={label} value={value as Float32Value} update={update} />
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
  rows,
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
  const listKeys = descriptor.listKeyFields ?? descriptor.keyFields
  const editableKey = (key: string) => !!descriptor.editableKeyFields?.includes(key)
  const mainFields = descriptor.fields.filter(
    (f) => !descriptor.keyFields.includes(f.key) || editableKey(f.key),
  )
  const tag = descriptor.singleRecord
    ? descriptor.id.toUpperCase()
    : descriptor.editableKeyFields?.length
      ? '#' +
        displayText(row.values[listKeys[0]]) +
        ' · ' +
        descriptor.keyFields.map((key) => displayText(row.values[key])).join(' · ')
      : descriptor.keyFields.length === 1 &&
          descriptor.fields.find((f) => f.key === descriptor.keyFields[0])?.kind === 'unicode'
        ? displayText(row.values[descriptor.keyFields[0]])
        : '#' + row.id
  const tabs: { key: Tab; label: string }[] = (Object.keys(structuredGroupLabels) as StructuredGroup[])
    .filter((key): key is Tab => key !== 'description' && key !== 'coordinates')
    .map((key) => ({ key, label: t(...structuredGroupLabels[key]) }))
  const visibleTabs = tabs.filter(({ key }) => mainFields.some((f) => fieldTab(f) === key))
  const activeTab = visibleTabs.some((b) => b.key === tab) ? tab : visibleTabs[0]?.key
  const tabFields = mainFields.filter((f) => fieldTab(f) === activeTab)
  const fields = tabFields.filter((f) => structuredFieldEnabled(f, row.values))
  const changed = modified.has(row.id)
  function renderField(field: StructuredField) {
    return (
      <FieldControl
        key={row.id + ':' + field.key}
        field={field}
        value={row.values[field.key]}
        update={(value, separate) => update({ [field.key]: value }, separate)}
        validateRename={
          editableKey(field.key)
            ? (text) => {
                try {
                  const next = structuredKey(profile, {
                    ...row.values,
                    [field.key]: ascfText(row.values[field.key] as AscfValue, text),
                  })
                  if (next !== row.id && rows.some((item) => item.id === next))
                    return t('Это имя команды уже используется.', 'This command name is already in use.')
                } catch {
                  return t(
                    'Введите непустое имя без пробелов и управляющих символов.',
                    'Enter a nonempty name without whitespace or control characters.',
                  )
                }
              }
            : undefined
        }
      />
    )
  }
  // Coordinates and counted categories are declared by the schema. Group
  // adjacent controls together without assigning a separate editor to a DAT.
  const groups = fields.reduce<StructuredField[][]>((result, field) => {
    const grouped = field.group === 'coordinates' || field.group === 'categories'
    const last = result.at(-1)
    if (grouped && last?.[0].group === field.group) last.push(field)
    else result.push([field])
    return result
  }, [])
  return (
    <section
      className={
        'panel inspector structuredInspector' + (descriptor.singleRecord ? ' singleRecordInspector' : '')
      }
      aria-label={t('Редактирование', 'Editing')}
    >
      <div className="panelHead">
        <HintButton className="back" label={t('К списку', 'Back to list')} onClick={back}>
          <ArrowLeft />
        </HintButton>
        <h2>{descriptor.singleRecord ? t('Документ', 'Document') : t('Запись', 'Record')}</h2>
        <span className="tag idTag" title={tag}>
          {tag}
        </span>
        {changed && <span className="structuredEdited">{t('Изменено', 'Modified')}</span>}
        <div className="spacer" />
        <HintButton
          label={t('Восстановить исходную запись', 'Restore original record')}
          disabled={!original || !changed}
          onClick={reset}
        >
          <RotateCcw />
        </HintButton>
        {!hasFixedStructuredRows(profile) && (
          <>
            <HintButton label={t('Дублировать', 'Duplicate')} onClick={duplicate}>
              <Copy />
            </HintButton>
            <HintButton className="dangerIcon" label={t('Удалить', 'Delete')} onClick={remove}>
              <Trash2 />
            </HintButton>
          </>
        )}
      </div>
      <div className="structuredIdentity">
        <span>
          {t(...descriptor.label)}
          {descriptor.fields.some((f) => f.virtual) && (
            <small className="structuredOrdinalHint">
              {t('Порядковый ключ · не хранится в DAT', 'Ordinal key · not stored in DAT')}
            </small>
          )}
        </span>
        <div className="structuredIdentityKeys">
          {listKeys.map((key) => (
            <span
              key={key}
              title={
                descriptor.keyFields.includes(key) && !editableKey(key)
                  ? t('Ключ записи не меняется', 'Record key is fixed')
                  : undefined
              }
            >
              <small>{t(...descriptor.fields.find((f) => f.key === key)!.label)}</small>
              <b>{displayText(row.values[key])}</b>
            </span>
          ))}
        </div>
      </div>
      {visibleTabs.length > 1 && (
        <div
          className={'tabs structuredTabs' + (visibleTabs.length > 6 ? ' multiTabs' : '')}
          role="group"
          aria-label={t('Поля записи', 'Record fields')}
        >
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
          {fields.length !== tabFields.length && (
            <p className="structuredAdvancedHint">
              {t(
                'Некоторые поля не применяются при текущих параметрах записи и отсутствуют в DAT.',
                'Some fields do not apply to the current record settings and are absent from the DAT.',
              )}
            </p>
          )}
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
          {groups.map((entries) => {
            const first = entries[0]
            if (first.group !== 'coordinates' && first.group !== 'categories') return renderField(first)
            return (
              <fieldset
                key={row.id + ':' + first.key}
                className={
                  'structuredFieldGroup ' +
                  (first.group === 'coordinates' ? 'structuredCoordinates' : 'structuredCategories')
                }
              >
                <legend>{t(...first.groupLabel)}</legend>
                {entries.map(renderField)}
              </fieldset>
            )
          })}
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
