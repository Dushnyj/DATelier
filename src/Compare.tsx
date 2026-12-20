import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  FilePlus2,
  FileText,
  GitCompareArrows,
  Rows3,
} from 'lucide-react'
import {
  allSets,
  color,
  diff,
  merge,
  type Difference,
  type Layout,
  type Row,
  type SetName,
  type Translate,
} from './model.ts'
import type { DocumentFile } from './files.ts'
import { CompareDetails } from './CompareDetails.tsx'
import { comparisonLabels, sideDifferenceSummary } from './comparePresentation.ts'
import { Modal, Query, useT } from './ui.tsx'
import './compare-list.css'

interface Props {
  base: DocumentFile
  rows: Row[]
  donor?: DocumentFile
  open: () => void
  apply: (rows: Row[], id: number, n: number) => boolean
  sourceChoices?: { key: string; label: string }[]
  chooseSource?: (key: string) => void
  busy?: boolean
  sourceLabel?: string
}

type DetailsSelection = { id: number; group?: SetName }
type Viewport = { top: number; height: number; rowHeight: number }
const defaultRowHeight = 24
const overscan = 10

function CompareSide({
  item,
  side,
  layout,
  onClick,
  t,
}: {
  item: Difference
  side: 'base' | 'other'
  layout: Layout
  onClick: () => void
  t: Translate
}) {
  const row = item[side]
  const sideName = side === 'base' ? t('Рабочий файл', 'Working file') : t('Источник', 'Source')
  if (!row) {
    return (
      <button
        type="button"
        className="compare-side compare-side-missing"
        data-side={side}
        onClick={onClick}
        aria-label={`${sideName} · #${item.id} · ${t('Нет записи', 'No record')}`}
      >
        <span>{t('Нет записи', 'No record')}</span>
      </button>
    )
  }
  const context = row.message || t('Чат: нет текста', 'Chat: no text')
  const summary = sideDifferenceSummary(item, side, t, layout)
  const changedChat =
    item.changes.includes('chat') && !!item.base && !!item.other && item.base.message !== item.other.message
  const changedPaint = item.changes.includes('paint') && !!item.base && !!item.other
  return (
    <button
      type="button"
      className="compare-side"
      data-side={side}
      data-chat-changed={changedChat}
      aria-label={`${sideName} · #${item.id} · ${context}${summary ? ' · ' + summary : ''}`}
      title={`${context}${summary ? '\n' + summary : ''}`}
      onClick={onClick}
    >
      <span className="compare-side-context" style={{ color: color(row) }}>
        {context}
      </span>
      {!!summary && (
        <span className="compare-side-values">
          {changedPaint && (
            <i
              className="swatch"
              style={{ backgroundColor: color(row), opacity: row.opacity / 255 }}
              aria-hidden="true"
            />
          )}
          <span>{summary}</span>
        </span>
      )}
    </button>
  )
}

function ChoiceSelect({
  choices,
  choose,
  busy,
  t,
}: {
  choices: { key: string; label: string }[]
  choose?: (key: string) => void
  busy: boolean
  t: Translate
}) {
  if (!choices.length || !choose) return null
  return (
    <select
      className="compare-source-select"
      aria-label={t('Источник сравнения', 'Comparison source')}
      value=""
      disabled={busy}
      onChange={(e) => {
        if (e.target.value) choose(e.target.value)
      }}
    >
      <option value="" disabled>
        {busy ? t('Чтение файла…', 'Reading file…') : t('Выбрать источник', 'Choose source')}
      </option>
      {choices.map(({ key, label }) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  )
}

export function Compare({
  base,
  rows,
  donor,
  open,
  apply,
  sourceChoices = [],
  chooseSource,
  busy = false,
  sourceLabel,
}: Props) {
  const t = useT()
  const count = (n: number) => n.toLocaleString(t('ru-RU', 'en-US'))
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [groups, setGroups] = useState<SetName[]>([...allSets])
  const [q, setQ] = useState('')
  const [details, setDetails] = useState<DetailsSelection>()
  const [confirm, setConfirm] = useState(false)
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 640, rowHeight: defaultRowHeight })
  const scroll = useRef<HTMLDivElement>(null)
  const tableHead = useRef<HTMLDivElement>(null)
  const selectAll = useRef<HTMLInputElement>(null)
  const labels = comparisonLabels(t)
  const differences = useMemo(
    () => (donor ? diff(rows, donor.rows, groups, base.layout) : []),
    [donor, rows, groups, base.layout],
  )
  const query = q.trim().toLocaleLowerCase()
  const filtered = useMemo(
    () =>
      differences.filter((d) =>
        [
          d.id,
          d.base?.message,
          d.other?.message,
          d.base?.subMessage,
          d.other?.subMessage,
          d.base?.itemSound,
          d.other?.itemSound,
          d.base?.type,
          d.other?.type,
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(query),
      ),
    [query, differences],
  )
  const allowed = useMemo(() => filtered.filter((d) => d.other), [filtered])
  const chosen = useMemo(() => allowed.filter((d) => selected.has(d.id)), [allowed, selected])
  const allChosen = allowed.length > 0 && chosen.length === allowed.length
  const newCount = filtered.filter((d) => !d.base).length
  const workingOnlyCount = filtered.filter((d) => !d.other).length
  const changedCount = filtered.length - newCount - workingOnlyCount
  const detailItem = details && filtered.find((d) => d.id === details.id)

  // A fixed row height and a single scroll range cover every match, while only
  // the viewport and a small overscan window are mounted in the DOM.
  useLayoutEffect(() => {
    const el = scroll.current
    const header = tableHead.current
    if (!el || !header) return
    const measure = () => {
      const cssHeight = parseFloat(getComputedStyle(el).getPropertyValue('--comparison-row-h'))
      const height = Math.max(0, el.clientHeight - header.getBoundingClientRect().height)
      setViewport({ top: el.scrollTop, height, rowHeight: cssHeight > 0 ? cssHeight : defaultRowHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(header)
    return () => observer.disconnect()
  }, [donor])

  useLayoutEffect(() => {
    setSelected(new Set())
    setQ('')
    setDetails(undefined)
    setConfirm(false)
  }, [donor])
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el) return
    el.scrollTop = 0
    setViewport((v) => ({ ...v, top: 0 }))
  }, [donor, q, groups])
  // Working history may change through undo/redo; stale selections must not
  // silently transfer a newly changed field from a different diff snapshot.
  useLayoutEffect(() => {
    setSelected(new Set())
    setConfirm(false)
  }, [rows])
  useLayoutEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = chosen.length > 0 && !allChosen
  }, [chosen.length, allChosen, donor])

  const maxTop = Math.max(0, filtered.length * viewport.rowHeight - viewport.height)
  const top = Math.min(viewport.top, maxTop)
  const first = Math.max(0, Math.floor(top / viewport.rowHeight) - overscan)
  const end = Math.min(filtered.length, Math.ceil((top + viewport.height) / viewport.rowHeight) + overscan)

  function toggle(id: number) {
    if (busy) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function changeGroup(k: SetName) {
    if (busy || (groups.includes(k) && groups.length === 1)) return
    setGroups(groups.includes(k) ? groups.filter((n) => n !== k) : [...groups, k])
    setSelected(new Set())
    setDetails(undefined)
  }

  const chooser = <ChoiceSelect choices={sourceChoices} choose={chooseSource} busy={busy} t={t} />
  if (!donor)
    return (
      <section className="panel compare-workspace">
        <div className="panelHead compare-topbar">
          <GitCompareArrows />
          <h2>{t('Сравнение файлов', 'Compare files')}</h2>
        </div>
        <div className="empty compare-empty-state">
          <ArrowLeftRight />
          <h2>{t('Выберите источник сравнения', 'Choose a comparison source')}</h2>
          <p>
            {t(
              'Записи сопоставляются по ID. Из источника можно выборочно перенести отличающиеся поля в рабочий файл.',
              'Records are matched by ID. Copy the selected differing fields from the source into the working file.',
            )}
          </p>
          <span className="compare-current-file">
            <FileText /> {t('Рабочий файл', 'Working file')} · {base.name} · {count(rows.length)}{' '}
            {t('зап.', 'records')}
          </span>
          <div className="compare-empty-actions">
            {chooser}
            <button type="button" className="primary" disabled={busy} onClick={open}>
              <FilePlus2 /> {t('Открыть второй файл', 'Open second file')}
            </button>
          </div>
        </div>
      </section>
    )

  const fileLanguage = (name: string) => name.match(/^systemmsg-(e|ru)(?:[.-]|$)/i)?.[1]?.toLowerCase()
  const baseLanguage = fileLanguage(base.name)
  const donorLanguage = fileLanguage(donor.name)
  const crossLanguage = !!baseLanguage && !!donorLanguage && baseLanguage !== donorLanguage
  const detail = (item: Difference, group?: SetName) => setDetails({ id: item.id, group })

  return (
    <section className="panel compare-workspace">
      <div className="panelHead compare-topbar">
        <GitCompareArrows />
        <h2>{t('Сравнение', 'Compare')}</h2>
        <span className="compare-direction-note">
          <ArrowLeft /> {t('Перенос справа налево', 'Transfer right to left')}
        </span>
        <div className="spacer" />
        <div className="compare-source-actions">
          {chooser}
          <button type="button" className="outline" disabled={busy} onClick={open}>
            <FilePlus2 />
            {t('Другой файл', 'Replace file')}
          </button>
        </div>
      </div>
      <div className="compare-toolbar">
        <Query
          id="list-query"
          value={q}
          onChange={(v) => {
            setQ(v)
            setSelected(new Set())
            setDetails(undefined)
          }}
          onSubmit={() => scroll.current?.focus()}
        />
        <div
          className="compare-filters"
          role="group"
          aria-label={t('Группы сравнения и переноса', 'Comparison and transfer groups')}
        >
          <span className="compare-filter-label">
            {t('Поля сравнения и переноса:', 'Compare and transfer:')}
          </span>
          {allSets.map((k) => (
            <button
              type="button"
              key={k}
              className="outline"
              disabled={busy}
              aria-pressed={groups.includes(k)}
              onClick={() => changeGroup(k)}
            >
              {groups.includes(k) && <Check aria-hidden="true" />}
              {labels[k]}
            </button>
          ))}
        </div>
      </div>
      <div
        className="compare-list-scroll"
        ref={scroll}
        tabIndex={0}
        aria-label={t('Различающиеся записи', 'Differing records')}
        onScroll={(e) => {
          const y = e.currentTarget.scrollTop
          setViewport((v) => (v.top === y ? v : { ...v, top: y }))
        }}
      >
        <div
          className="compare-list-table"
          role="table"
          aria-label={t('Сравнение сообщений', 'Message comparison')}
          aria-rowcount={filtered.length + 1}
        >
          <div className="compare-list-head compare-list-grid" role="row" aria-rowindex={1} ref={tableHead}>
            <div className="compare-check-column" role="columnheader">
              <input
                ref={selectAll}
                type="checkbox"
                aria-label={t('Выбрать все найденные', 'Select all matches')}
                checked={allChosen}
                disabled={!allowed.length || busy}
                onChange={(e) =>
                  setSelected(e.target.checked ? new Set(allowed.map((d) => d.id)) : new Set())
                }
              />
            </div>
            <span className="compare-id-column" role="columnheader">
              ID
            </span>
            <div className="compare-file-head compare-target" role="columnheader">
              <span className="compare-role-label">
                {t('Рабочий файл · получает изменения', 'Working file · receives changes')}
              </span>
              <strong title={base.name}>{base.name}</strong>
              <small>
                {count(rows.length)} {t('зап.', 'records')}
              </small>
            </div>
            <span
              className="compare-arrow-column"
              role="columnheader"
              title={t('Направление переноса', 'Transfer direction')}
            >
              <ArrowLeft />
            </span>
            <div className="compare-file-head compare-source" role="columnheader">
              <span className="compare-role-label">
                {t('Источник · не изменяется', 'Source · not modified')}
                {sourceLabel ? ' · ' + sourceLabel : ''}
              </span>
              <strong title={donor.name}>{donor.name}</strong>
              <small>
                {count(donor.rows.length)} {t('зап.', 'records')}
              </small>
            </div>
            <span className="compare-group-head" role="columnheader">
              {t('Различия', 'Differences')} <small>{t('Нажмите для деталей', 'Click for details')}</small>
            </span>
          </div>
          {filtered.length > 0 ? (
            <div
              className="compare-list-body"
              role="rowgroup"
              style={{ height: filtered.length * viewport.rowHeight }}
            >
              <div
                className="compare-list-window"
                style={{ transform: `translateY(${first * viewport.rowHeight}px)` }}
              >
                {filtered.slice(first, end).map((d, index) => (
                  <div
                    className="compare-row compare-list-grid"
                    role="row"
                    aria-rowindex={first + index + 2}
                    key={d.id}
                    data-id={d.id}
                    data-selected={selected.has(d.id)}
                    data-kind={!d.base ? 'new' : !d.other ? 'working-only' : 'changed'}
                  >
                    <div className="compare-check-column" role="cell">
                      <input
                        type="checkbox"
                        checked={selected.has(d.id)}
                        aria-label={'ID ' + d.id}
                        onChange={() => toggle(d.id)}
                        disabled={!d.other || busy}
                      />
                    </div>
                    <div className="compare-id-column" role="cell">
                      <button
                        type="button"
                        className="mono"
                        onClick={() => detail(d)}
                        aria-label={`${t('Различия', 'Differences')} · #${d.id}`}
                        title={`${t('Различия', 'Differences')} · #${d.id}`}
                      >
                        {d.id}
                      </button>
                    </div>
                    <div className="compare-side-column" role="cell">
                      <CompareSide
                        item={d}
                        side="base"
                        layout={base.layout}
                        t={t}
                        onClick={() => detail(d)}
                      />
                    </div>
                    <span className="compare-row-separator" role="cell" aria-hidden="true" />
                    <div className="compare-side-column" role="cell">
                      <CompareSide
                        item={d}
                        side="other"
                        layout={base.layout}
                        t={t}
                        onClick={() => detail(d)}
                      />
                    </div>
                    <div className="compare-row-groups" role="cell">
                      {!d.base || !d.other ? (
                        <button
                          className={`compare-chip compare-chip-${!d.base ? 'new' : 'missing'}`}
                          type="button"
                          onClick={() => detail(d)}
                        >
                          {!d.base
                            ? t('Только в источнике', 'Source only')
                            : t('Только в рабочем', 'Working only')}
                        </button>
                      ) : (
                        d.changes.map((k) => (
                          <button
                            key={k}
                            className={`compare-chip compare-chip-${k}`}
                            type="button"
                            aria-label={`${labels[k]} · #${d.id}`}
                            title={`${labels[k]} · #${d.id}`}
                            onClick={() => detail(d, k)}
                          >
                            {labels[k]}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="empty compare-no-results">
              <Rows3 />
              <h3>
                {query
                  ? t('Нет совпадений', 'No matches')
                  : t('Выбранные поля совпадают', 'Selected fields match')}
              </h3>
            </div>
          )}
        </div>
      </div>
      <div className="compare-list-footer">
        <div className="compare-counts">
          <strong>
            {t('Различающихся записей:', 'Differing records:')} {count(filtered.length)}
          </strong>
          {!!query && (
            <span>
              {t('из', 'of')} {count(differences.length)}
            </span>
          )}
          <span>
            {t('Изменены:', 'Changed:')} {count(changedCount)}
          </span>
          {!!newCount && (
            <span className="compare-count-new">
              {t('Новые:', 'New:')} {count(newCount)}
            </span>
          )}
          {!!workingOnlyCount && (
            <span>
              {t('Только рабочий:', 'Working only:')} {count(workingOnlyCount)}
            </span>
          )}
        </div>
        <div className="compare-transfer-actions">
          <span>
            {t('Выбрано:', 'Selected:')} {count(chosen.length)}
          </span>
          <button
            type="button"
            className="primary"
            disabled={!chosen.length || busy}
            onClick={() => setConfirm(true)}
          >
            <ArrowLeft /> {t('Перенести', 'Transfer')} ({chosen.length})
          </button>
        </div>
      </div>
      {detailItem && (
        <CompareDetails
          item={detailItem}
          baseName={base.name}
          donorName={donor.name}
          layout={base.layout}
          initialGroup={details?.group}
          close={() => setDetails(undefined)}
        />
      )}
      {confirm && chosen.length > 0 && (
        <Modal title={t('Перенести изменения?', 'Transfer changes?')} onClose={() => setConfirm(false)}>
          <div className="dialogBody compare-transfer-confirm">
            <div className="compare-confirm-direction">
              <div>
                <small>{t('Рабочий файл · в него', 'Working file · receives')}</small>
                <strong>{base.name}</strong>
              </div>
              <ArrowLeft />
              <div>
                <small>{t('Источник · из него', 'Source · from')}</small>
                <strong>{donor.name}</strong>
              </div>
            </div>
            <p>
              {t('Выбрано записей:', 'Selected records:')} <b>{count(chosen.length)}</b>.
            </p>
            <p>
              {t('Группы полей:', 'Field groups:')} {groups.map((g) => labels[g]).join(', ')}.
            </p>
            {crossLanguage &&
              (groups.includes('chat') || groups.includes('screen') || chosen.some((d) => !d.base)) && (
                <p className="warning">
                  {t(
                    'Вы сравниваете файлы разных языков. Перенос текста или новых записей может заменить перевод и режим кодировки.',
                    'The files use different languages. Transferring text or new records may replace a translation and its encoding mode.',
                  )}
                </p>
              )}
            <p className="muted">
              {t(
                'Новые записи будут скопированы полностью. Записи, отсутствующие в источнике, не удаляются. Изменения можно отменить.',
                'New records are copied in full. Records missing in the source are not deleted. You can undo the changes.',
              )}
            </p>
            <div className="actions">
              <button type="button" className="outline" onClick={() => setConfirm(false)}>
                {t('Отмена', 'Cancel')}
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => {
                  const success = apply(merge(rows, chosen, base.layout), chosen[0].id, chosen.length)
                  setConfirm(false)
                  if (success) setSelected(new Set())
                }}
              >
                {t('Применить', 'Apply')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
