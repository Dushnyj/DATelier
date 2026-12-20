import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Monitor, Volume2, Plus, SlidersHorizontal, SearchX, X } from 'lucide-react'
import { color, DEFAULT_COLOR, isColored, type Row } from './model.ts'
import { Dropdown, Query, useT, HintButton } from './ui.tsx'

interface Props {
  rows: Row[]
  id: number | null
  modified: Set<number>
  choose: (id: number) => void
  add: () => void
  reveal: number
}

export function Dictionary({ rows, id, modified, choose, add, reveal }: Props) {
  const t = useT(),
    [q, setQ] = useState(''),
    [flag, setFlag] = useState('all'),
    [type, setType] = useState(''),
    [coloredOnly, setColoredOnly] = useState(false),
    [filters, setFilters] = useState(false)
  const [desc, setDesc] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const active = flag !== 'all' || type !== '' || coloredOnly
  const types = useMemo(() => Array.from(new Set(rows.map((r) => r.type).filter(Boolean))).sort(), [rows])
  const sorted = useMemo(() => [...rows].sort((a, b) => (desc ? b.id - a.id : a.id - b.id)), [rows, desc])
  const items = useMemo(() => {
    const s = q.trim().toLocaleLowerCase()
    return sorted.filter(
      (r) =>
        (!s ||
          String(r.id).includes(s) ||
          r.message.toLocaleLowerCase().includes(s) ||
          r.subMessage.toLocaleLowerCase().includes(s) ||
          r.itemSound.toLocaleLowerCase().includes(s)) &&
        (!type || type === r.type) &&
        (!coloredOnly || isColored(r)) &&
        (flag === 'all' ||
          (flag === 'screen' && r.position !== 0) ||
          (flag === 'sound' && r.itemSound) ||
          (flag === 'modified' && modified.has(r.id)) ||
          (flag === 'chatOnly' && !r.position)),
    )
  }, [q, flag, type, coloredOnly, sorted, modified])
  const [viewport, measure] = useState({ height: 720, top: 0, row: 32 })
  const lastReveal = useRef(-1)
  function clear() {
    setFlag('all')
    setType('')
    setColoredOnly(false)
    setQ('')
  }
  const index = items.findIndex((r) => r.id === id)
  useLayoutEffect(() => {
    const el = list.current!
    const resize = new ResizeObserver(() => {
      if (!el.clientHeight) return
      const row = parseFloat(getComputedStyle(el).getPropertyValue('--row-h'))
      measure({ height: el.clientHeight, top: el.scrollTop, row })
    })
    resize.observe(el)
    return () => resize.disconnect()
  }, [])
  const { height, top, row: rowHeight } = viewport
  const first = Math.max(0, Math.floor(top / rowHeight) - 6)
  const end = Math.min(items.length, Math.ceil((top + height) / rowHeight) + 6)
  useLayoutEffect(() => {
    list.current!.scrollTop = 0
    measure((m) => ({ ...m, top: 0 }))
  }, [q, flag, type, coloredOnly, desc])
  useLayoutEffect(() => {
    const el = list.current!
    const changed = lastReveal.current !== reveal
    lastReveal.current = reveal
    if (changed && index === -1 && id !== null && (q || active)) {
      clear()
      return
    }
    if (index < 0 || !el.clientHeight) return
    if (
      changed ||
      index * rowHeight < el.scrollTop ||
      (index + 1) * rowHeight > el.scrollTop + el.clientHeight
    ) {
      el.scrollTop = Math.max(
        0,
        index * rowHeight -
          (changed ? Math.floor(height / 2) : index * rowHeight < el.scrollTop ? 0 : height - rowHeight),
      )
      measure((v) => ({ ...v, top: el.scrollTop }))
    }
  }, [id, reveal, desc, rowHeight])
  function go(i: number) {
    const next = items[Math.min(items.length - 1, Math.max(0, i))]
    if (next) choose(next.id)
  }
  const page = Math.max(1, Math.floor(height / rowHeight) - 1)
  return (
    <section className="panel dictionary" aria-label={t('Список сообщений', 'Message list')}>
      <div className="toolbar">
        <Query
          id="list-query"
          value={q}
          onChange={setQ}
          onSubmit={() => {
            if (items.length) {
              list.current?.focus()
              go(0)
            }
          }}
        />
        <button
          className={'outline filterBtn ' + (active || filters ? 'marked' : '')}
          onClick={() => setFilters(!filters)}
          aria-label={t('Фильтры', 'Filters')}
          aria-expanded={filters}
        >
          <SlidersHorizontal />
          <span>
            {t('Фильтры', 'Filters')}
            {active ? ' •' : ''}
          </span>
        </button>
        <button className="add outline" onClick={add} aria-label={t('Добавить', 'Add')}>
          <Plus />
          <span>{t('Добавить', 'Add')}</span>
        </button>
      </div>
      {filters && (
        <div className="filters">
          <Dropdown
            value={flag}
            label={t('Показать', 'Show')}
            onChange={setFlag}
            options={[
              ['all', t('Все сообщения', 'All messages')],
              ['screen', t('На экране', 'On screen')],
              ['sound', t('Со звуком', 'With sound')],
              ['modified', t('Изменённые', 'Modified')],
              ['chatOnly', t('Только в чате', 'Chat only')],
            ]}
          />
          <Dropdown
            label={t('Тип', 'Type')}
            value={type}
            onChange={setType}
            options={[['', t('Все типы', 'All types')], ...types.map((s) => [s, s] as const)]}
          />
          <label
            className="coloredOnly"
            title={t(
              'Цвет отличается от ' + DEFAULT_COLOR + ' или непрозрачность ниже 100%',
              'Color differs from ' + DEFAULT_COLOR + ' or opacity is below 100%',
            )}
          >
            <input
              type="checkbox"
              checked={coloredOnly}
              onChange={(e) => setColoredOnly(e.target.checked)}
            />
            {t('Только цветные', 'Only colored')}
          </label>
          <HintButton
            label={t('Сбросить фильтры', 'Clear filters')}
            onClick={() => {
              clear()
              setFilters(false)
            }}
          >
            <X />
          </HintButton>
        </div>
      )}
      <div className="record head">
        <button onClick={() => setDesc(!desc)} title={t('Сортировать по ID', 'Sort by ID')}>
          ID {desc ? <ArrowDown /> : <ArrowUp />}
        </button>
        <span>
          {t('Сообщение', 'Message')}
          {(q || active) && <small> · {items.length}</small>}
        </span>
        <span className="kind">{t('Тип', 'Type')}</span>
        <span>{t('Экран', 'Screen')}</span>
        <span>{t('Звук', 'Sound')}</span>
      </div>
      <div
        className="records"
        ref={list}
        role="listbox"
        aria-label={t('Записи', 'Records')}
        tabIndex={0}
        aria-activedescendant={index >= first && index < end ? 'row-' + id : undefined}
        onScroll={(e) => {
          const y = e.currentTarget.scrollTop
          measure((v) => ({ ...v, top: y }))
        }}
        onKeyDown={(e) => {
          const moves: Record<string, number> = {
            ArrowDown: index + 1,
            ArrowUp: index - 1,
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
            style={{
              position: 'absolute',
              inset: '0 0 auto',
              transform: 'translateY(' + first * rowHeight + 'px)',
            }}
          >
            {items.slice(first, end).map((r, i) => (
              <button
                tabIndex={-1}
                role="option"
                aria-posinset={first + i + 1}
                aria-setsize={items.length}
                id={'row-' + r.id}
                key={r.id}
                className={'record row' + (modified.has(r.id) ? ' edited' : '')}
                style={{ color: color(r) }}
                aria-selected={id === r.id}
                onClick={() => {
                  list.current?.focus({ preventScroll: true })
                  choose(r.id)
                }}
                title={r.id + ' · ' + r.message}
              >
                <span className={'mono ' + (r.id > 999999 ? 'long' : '')}>{r.id}</span>
                <span className="msg">{r.message || r.subMessage || t('Без текста', 'No text')}</span>
                <span className="kind">{r.type || '—'}</span>
                <span>
                  {r.position ? (
                    <Monitor aria-label={t('На экране', 'On screen')} />
                  ) : (
                    <span className="dash">–</span>
                  )}
                </span>
                <span>
                  {r.itemSound ? (
                    <Volume2 aria-label={t('Со звуком', 'With sound')} />
                  ) : (
                    <span className="dash">–</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
        {!items.length && (
          <div className="empty">
            <SearchX />
            <h3>
              {rows.length
                ? t('Совпадений нет', 'No results')
                : t('В файле нет сообщений', 'No messages in file')}
            </h3>
            <button className="outline" onClick={rows.length ? clear : add}>
              {rows.length
                ? t('Очистить фильтры', 'Reset filters')
                : t('Добавить сообщение', 'Add message')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
