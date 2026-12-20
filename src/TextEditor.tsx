import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  ListPlus,
  PencilLine,
  Plus,
  RotateCcw,
  SearchX,
  Trash2,
} from 'lucide-react'
import { latin, MAX_TEXT } from './model.ts'
import { getTextProfile, type TextProfileId } from './profiles.ts'
import { patchText, type TextRow } from './textTable.ts'
import { HintButton, Query, useT } from './ui.tsx'
import './text-editor.css'

interface Props {
  profile: TextProfileId
  rows: TextRow[]
  id: number | null
  reveal: number
  modified: ReadonlySet<number>
  original?: TextRow
  choose: (id: number) => void
  add: () => void
  update: (patch: Partial<Omit<TextRow, 'id'>>, separateEdit?: boolean) => void
  duplicate: () => void
  remove: () => void
  reset: () => void
  back: () => void
}

// A textarea displays CR and CRLF as LF. Keep unchanged line endings in the binary
// record, and use the original style for newly entered line breaks.
function preserveLineEndings(previous: string, value: string) {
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

function TextDictionary({ profile, rows, id, reveal, modified, choose, add }: Props) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [changedOnly, setChangedOnly] = useState(false)
  const [descending, setDescending] = useState(false)
  const sorted = useMemo(
    () => [...rows].sort((a, b) => (descending ? b.id - a.id : a.id - b.id)),
    [rows, descending],
  )
  const items = useMemo(() => {
    const search = query.trim().toLocaleLowerCase()
    return sorted.filter(
      (row) =>
        (!changedOnly || modified.has(row.id)) &&
        (!search || String(row.id).includes(search) || row.text.toLocaleLowerCase().includes(search)),
    )
  }, [sorted, changedOnly, modified, query])
  const list = useRef<HTMLDivElement>(null)
  const lastReveal = useRef(-1)
  const pendingReveal = useRef(false)
  const lastSelection = useRef<number | null>(null)
  const [viewport, setViewport] = useState({ height: 720, top: 0, rowHeight: 24 })
  const { height, top, rowHeight } = viewport
  const index = items.findIndex((row) => row.id === id)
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
    const el = list.current!
    el.scrollTop = 0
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
      el.scrollTop = Math.max(
        0,
        y - (center ? Math.floor(el.clientHeight / 2) : y < el.scrollTop ? 0 : el.clientHeight - rowHeight),
      )
      setViewport((v) => ({ ...v, top: el.scrollTop }))
    }
  }, [index, id, reveal, descending, rowHeight, height, filtered])
  function go(i: number) {
    const row = items[Math.max(0, Math.min(items.length - 1, i))]
    if (row) choose(row.id)
  }

  const label = t(...getTextProfile(profile).recordLabel)
  return (
    <section className="panel dictionary textDictionary" aria-label={t('Список записей', 'Record list')}>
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
      <div className="record textRecord head">
        <button onClick={() => setDescending(!descending)} title={t('Сортировать по ID', 'Sort by ID')}>
          ID {descending ? <ArrowDown /> : <ArrowUp />}
        </button>
        <span>
          {label}
          {filtered && (
            <small>
              {' '}
              · {items.length} / {rows.length}
            </small>
          )}
        </span>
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
          <div className="textVisibleRows" style={{ transform: `translateY(${first * rowHeight}px)` }}>
            {items.slice(first, end).map((row, i) => (
              <button
                tabIndex={-1}
                role="option"
                aria-posinset={first + i + 1}
                aria-setsize={items.length}
                id={'row-' + row.id}
                key={row.id}
                className={'record textRecord row' + (modified.has(row.id) ? ' edited' : '')}
                aria-selected={row.id === id}
                onClick={() => {
                  list.current?.focus({ preventScroll: true })
                  choose(row.id)
                }}
                title={row.id + ' · ' + row.text}
              >
                <span className={'mono' + (row.id > 9999999 ? ' long' : '')}>{row.id}</span>
                <span className={row.text ? 'textCell' : 'textCell quiet'}>
                  {row.text || t('Без текста', 'No text')}
                </span>
              </button>
            ))}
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

function TextInspector({
  row,
  profile,
  original,
  modified,
  update,
  reset,
  duplicate,
  remove,
  back,
}: Props & { row: TextRow }) {
  const t = useT()
  const descriptor = getTextProfile(profile)
  const [error, setError] = useState('')
  const isLatin = latin(row.text)
  const bytes = (row.text.length + Number(row.terminated)) * (row.mode === 'u' ? 2 : 1)
  const changed = modified.has(row.id)
  const label = t(...getTextProfile(profile).recordLabel)
  return (
    <section className="panel inspector textInspector" aria-label={t('Редактирование', 'Editing')}>
      <div className="panelHead">
        <HintButton className="back" label={t('К списку', 'Back to list')} onClick={back}>
          <ArrowLeft />
        </HintButton>
        <h2>{t('Запись', 'Record')}</h2>
        <span className="tag idTag">#{row.id}</span>
        {changed && <span className="textEdited">{t('Изменено', 'Modified')}</span>}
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
      <div className="editorScroll">
        <div className="form textForm">
          <div className="textSchema">
            <span>{t(...descriptor.label)}</span>
            <code>{descriptor.field} · ASCF</code>
          </div>
          <label className="field">
            {label}
            <textarea
              className="messageInput textInput"
              value={row.text}
              rows={5}
              spellCheck={false}
              maxLength={MAX_TEXT}
              placeholder={t('Без текста', 'No text')}
              aria-invalid={!!error}
              onChange={(e) => {
                const text = preserveLineEndings(row.text, e.target.value)
                if (text.length > MAX_TEXT || text.includes('\0') || /[\uD800-\uDFFF]/u.test(text)) {
                  setError(
                    t(
                      'Недопустимый символ или слишком длинная строка.',
                      'Invalid character or string too long.',
                    ),
                  )
                  return
                }
                setError('')
                update(patchText(row, text))
              }}
            />
          </label>
          <div className="textMetrics" aria-label={t('Размер строки', 'String size')}>
            <span>
              {t('Кодовых единиц:', 'Code units:')} <b>{row.text.length}</b>
            </span>
            <span>
              {t('Байты строки:', 'String bytes:')}{' '}
              <b>
                {bytes} {t('Б', 'B')}
              </b>
            </span>
          </div>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="textEncodingSection">
          <h3>{t('Двоичный формат', 'Binary format')}</h3>
          <div className="field">
            <span>{t('Кодировка ASCF', 'ASCF encoding')}</span>
            <div
              className="textEncodingOptions"
              role="group"
              aria-label={t('Кодировка ASCF', 'ASCF encoding')}
            >
              <button
                type="button"
                aria-pressed={row.mode === 'a'}
                disabled={!isLatin}
                onClick={() => update({ mode: 'a' }, true)}
              >
                <b>Latin-1</b>
                <small>a · {t('1 байт', '1 byte')}</small>
              </button>
              <button
                type="button"
                aria-pressed={row.mode === 'u'}
                onClick={() => update({ mode: 'u' }, true)}
              >
                <b>UTF-16LE</b>
                <small>u · {t('2 байта', '2 bytes')}</small>
              </button>
            </div>
            <p className="muted">
              {isLatin
                ? t(
                    'При вводе символов вне Latin-1 редактор автоматически выбирает UTF-16LE.',
                    'Characters outside Latin-1 automatically switch the encoding to UTF-16LE.',
                  )
                : t(
                    'Эта строка содержит символы вне Latin-1 и требует UTF-16LE.',
                    'This string contains characters outside Latin-1 and requires UTF-16LE.',
                  )}
            </p>
          </div>
          <label className="textTerminator">
            <input
              type="checkbox"
              checked={row.terminated}
              onChange={(e) => update({ terminated: e.target.checked }, true)}
            />
            <span>
              {t('Завершающий NUL', 'Trailing NUL')} <code>\0</code>
            </span>
          </label>
          <p className="muted textTerminatorHint">
            {t(
              'Отдельный нулевой символ в конце записи. Не входит в редактируемый текст.',
              'A separate zero character at the end of the record. Not part of the editable text.',
            )}
          </p>
        </div>
      </div>
    </section>
  )
}

export function TextEditor(props: Props) {
  const t = useT()
  const row = props.rows.find((row) => row.id === props.id)
  return (
    <>
      <TextDictionary {...props} />
      {row ? (
        <TextInspector key={row.id} {...props} row={row} />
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
