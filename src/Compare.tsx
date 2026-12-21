import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  FilePlus2,
  FileText,
  GitCompareArrows,
  Rows3,
} from 'lucide-react'
import { allSets, color, diff, merge, type Row, type SetName, type Translate } from './model.ts'
import type { DocumentFile } from './files.ts'
import { CompareDetails, SharedCompareDetails } from './CompareDetails.tsx'
import {
  displayRecordKey,
  type RecordDifference,
  type Identified,
  type RecordKey,
} from './recordComparison.ts'
import type { TextRow } from './textTable.ts'
import { getTextProfile, type TextProfileId } from './profiles.ts'
import {
  diffText,
  mergeText,
  textComparisonGroups,
  textComparisonLabels,
  presentTextDifferences,
  textDifferenceLabel,
  textSideSummary,
  type TextSetName,
} from './textComparison.ts'
import { comparisonLabels, sideDifferenceSummary } from './comparePresentation.ts'
import { getStructuredProfile, type StructuredProfileId } from './structuredProfiles.ts'
import type { StructuredRow } from './structuredTable.ts'
import {
  diffStructured,
  mergeStructured,
  structuredGroups,
  structuredComparisonLabels,
  presentStructuredDifferences,
  structuredSideDisplay,
  structuredSearchFields,
  structuredTransfersTranslation,
  type StructuredSetName,
} from './structuredComparison.ts'
import { Modal, Query, useT } from './ui.tsx'
import './compare-list.css'

type NamedDocument<R extends Identified> = { name: string; rows: R[] }
type TextCompareDocument = NamedDocument<TextRow> & { profile: TextProfileId }
type StructuredCompareDocument = NamedDocument<StructuredRow> & { profile: StructuredProfileId }

interface Props<R extends Identified, D extends NamedDocument<R>> {
  base: D
  rows: R[]
  donor?: D
  open: () => void
  apply: (rows: R[], id: R['id'], n: number) => boolean
  sourceChoices?: { key: string; label: string }[]
  chooseSource?: (key: string) => void
  busy?: boolean
  sourceLabel?: string
}

type SideDisplay = {
  context: string
  summary: string
  changedText?: boolean
  color?: string
  swatch?: { color: string; opacity: number }
}

type ComparisonAdapter<R extends Identified, D extends NamedDocument<R>, G extends string> = {
  groups: G[]
  labels: (t: Translate) => Record<G, string>
  compatible: (base: D, donor: D) => boolean
  diff: (rows: R[], other: R[], groups: G[], base: D) => RecordDifference<R, G>[]
  merge: (rows: R[], differences: RecordDifference<R, G>[], base: D) => R[]
  searchFields: (row: R) => string[]
  sideDisplay: (item: RecordDifference<R, G>, side: 'base' | 'other', base: D, t: Translate) => SideDisplay
  details: (
    item: RecordDifference<R, G>,
    base: D,
    donor: D,
    group: G | undefined,
    close: () => void,
    t: Translate,
  ) => ReactNode
  tableLabel: (t: Translate) => string
  changeLabel?: (item: RecordDifference<R, G>, group: G, t: Translate) => string
  transfersTranslation: (groups: G[]) => boolean
  keyKind?: 'structured' | 'compound' | 'wideCompound' | 'alias' | 'singleton' | 'textKey' | 'position'
  singletonLabel?: string
  transferNote?: (groups: G[], t: Translate) => string | undefined
}

type DetailsSelection<K extends RecordKey, G extends string> = { id: K; group?: G }
type Viewport = { top: number; height: number; rowHeight: number }
const defaultRowHeight = 24
const overscan = 10
const isAliasKey = (key: RecordKey) => typeof key === 'string' && key.startsWith('@')
const keyDescription = (key: RecordKey, t: Translate) =>
  isAliasKey(key) ? t('команда', 'command') + ' ' + displayRecordKey(key) : '#' + displayRecordKey(key)

function CompareSide<R extends Identified, G extends string>({
  item,
  side,
  display,
  onClick,
  t,
  recordTitle,
}: {
  item: RecordDifference<R, G>
  side: 'base' | 'other'
  display?: SideDisplay
  onClick: () => void
  t: Translate
  recordTitle?: string
}) {
  const sideName = side === 'base' ? t('Рабочий файл', 'Working file') : t('Источник', 'Source')
  const recordName = recordTitle ?? keyDescription(item.id, t)
  if (!display) {
    return (
      <button
        type="button"
        className="compare-side compare-side-missing"
        data-side={side}
        onClick={onClick}
        aria-label={`${sideName} · ${recordName} · ${t('Нет записи', 'No record')}`}
      >
        <span>{t('Нет записи', 'No record')}</span>
      </button>
    )
  }
  const { context, summary, changedText, color, swatch } = display
  return (
    <button
      type="button"
      className="compare-side"
      data-side={side}
      data-chat-changed={!!changedText}
      aria-label={`${sideName} · ${recordName} · ${context}${summary ? ' · ' + summary : ''}`}
      title={`${context}${summary ? '\n' + summary : ''}`}
      onClick={onClick}
    >
      <span className="compare-side-context" style={color ? { color } : undefined}>
        {context}
      </span>
      {!!summary && (
        <span className="compare-side-values">
          {swatch && (
            <i
              className="swatch"
              style={{ backgroundColor: swatch.color, opacity: swatch.opacity }}
              aria-hidden="true"
            />
          )}
          <span>{summary}</span>
        </span>
      )}
    </button>
  )
}

const systemComparison: ComparisonAdapter<Row, DocumentFile, SetName> = {
  groups: allSets,
  labels: comparisonLabels,
  compatible: (base, donor) => base.layout === donor.layout,
  diff: (rows, donor, groups, base) => diff(rows, donor, groups, base.layout),
  merge: (rows, differences, base) => merge(rows, differences, base.layout),
  searchFields: (row) => [row.message, row.subMessage, row.itemSound, row.type],
  sideDisplay(item, side, base, t) {
    const row = item[side]!
    const changedPaint = item.changes.includes('paint') && !!item.base && !!item.other
    return {
      context: row.message || t('Чат: нет текста', 'Chat: no text'),
      summary: sideDifferenceSummary(item, side, t, base.layout),
      color: color(row),
      changedText:
        item.changes.includes('chat') &&
        !!item.base &&
        !!item.other &&
        item.base.message !== item.other.message,
      swatch: changedPaint ? { color: color(row), opacity: row.opacity / 255 } : undefined,
    }
  },
  details(item, base, donor, initialGroup, close) {
    return (
      <CompareDetails
        item={item}
        baseName={base.name}
        donorName={donor.name}
        layout={base.layout}
        initialGroup={initialGroup}
        close={close}
      />
    )
  },
  tableLabel: (t) => t('Сравнение сообщений', 'Message comparison'),
  transfersTranslation: (groups) => groups.includes('chat') || groups.includes('screen'),
}

const textComparison: ComparisonAdapter<TextRow, TextCompareDocument, TextSetName> = {
  groups: textComparisonGroups,
  labels: textComparisonLabels,
  compatible: (base, donor) => base.profile === donor.profile,
  diff: diffText,
  merge: mergeText,
  searchFields: (row) => [row.text],
  sideDisplay(item, side, _base, t) {
    const row = item[side]!
    return {
      context: row.text || t('Пусто', 'Empty'),
      summary: textSideSummary(item, side, t),
      changedText: !!item.base && !!item.other && item.base.text !== item.other.text,
    }
  },
  details(item, base, donor, initialGroup, close, t) {
    return (
      <SharedCompareDetails
        item={item}
        baseName={base.name}
        donorName={donor.name}
        groups={textComparisonGroups}
        labels={textComparisonLabels(t)}
        fields={presentTextDifferences(item, t, getTextProfile(base.profile).field)}
        initialGroup={initialGroup}
        close={close}
      />
    )
  },
  tableLabel: (t) => t('Сравнение строк', 'String comparison'),
  changeLabel: (item, _group, t) => textDifferenceLabel(item, t),
  transfersTranslation: (groups) => groups.includes('text'),
}

function structuredComparison(
  profile: StructuredProfileId,
): ComparisonAdapter<StructuredRow, StructuredCompareDocument, StructuredSetName> {
  const groups = structuredGroups(profile)
  const descriptor = getStructuredProfile(profile)
  const alias = profile === 'commandname'
  const textKey =
    !alias &&
    descriptor.keyFields.some((key) =>
      ['ascf', 'unicode'].includes(descriptor.fields.find((f) => f.key === key)!.kind),
    )
  const ordinal = descriptor.fields.some((f) => f.virtual)
  return {
    groups,
    labels: (t) => structuredComparisonLabels(profile, t),
    compatible: (base, donor) => base.profile === donor.profile,
    diff: (rows, donor, active) => diffStructured(rows, donor, active, profile),
    merge: (rows, differences) => mergeStructured(rows, differences, profile),
    searchFields: (row) => structuredSearchFields(row, profile),
    sideDisplay: (item, side, _base, t) => structuredSideDisplay(item, side, profile, t),
    details(item, base, donor, initialGroup, close, t) {
      return (
        <SharedCompareDetails
          item={item}
          baseName={base.name}
          donorName={donor.name}
          groups={groups}
          labels={structuredComparisonLabels(profile, t)}
          fields={presentStructuredDifferences(item, profile, t)}
          recordTitle={
            descriptor.singleRecord
              ? descriptor.id.toUpperCase()
              : textKey
                ? displayRecordKey(item.id)
                : undefined
          }
          initialGroup={initialGroup}
          close={close}
        />
      )
    },
    tableLabel: (t) => t('Сравнение записей', 'Record comparison'),
    transfersTranslation: (active) => structuredTransfersTranslation(profile, active),
    singletonLabel: descriptor.singleRecord ? descriptor.id.toUpperCase() : undefined,
    keyKind: descriptor.singleRecord
      ? 'singleton'
      : alias
        ? 'alias'
        : textKey
          ? 'textKey'
          : descriptor.keyFields.length > 1
            ? profile === 'skillname' || profile === 'skillgrp'
              ? 'compound'
              : 'wideCompound'
            : ordinal
              ? 'position'
              : 'structured',
    transferNote: (active, t) => {
      if (ordinal)
        return t(
          'Сопоставление учитывает позиции или порядковые вхождения в исходном DAT. При добавлении или удалении записи номер вхождения вычисляется заново по порядку в рабочем файле.',
          'Records are matched by physical positions or occurrences. Adding or removing an entry derives its occurrence from the working file order.',
        )
      if (alias)
        return t(
          'Команды сопоставляются по точному имени. Переименованная команда считается новой; прежняя не удаляется автоматически.',
          'Commands are matched by the exact alias. A renamed command is a new record; the previous alias is not removed automatically.',
        )
      if (active.includes('set') || active.includes('enchant'))
        return t(
          'Поля комплекта и бонусы заточки переносятся целыми группами вместе со связанными счётчиками.',
          'Set fields and enchant bonuses are transferred as complete groups with their related counters.',
        )
      if (active.includes('coordinates'))
        return t(
          'Координаты X, Y и Z переносятся вместе, сохраняя исходные биты FLOAT32.',
          'X, Y and Z coordinates are transferred together, preserving their FLOAT32 bits.',
        )
      if (active.includes('categories'))
        return t(
          'Категория и список дополнительных категорий переносятся вместе.',
          'The category and additional category list are transferred together.',
        )
    },
  }
}

export function StructuredCompare(props: Props<StructuredRow, StructuredCompareDocument>) {
  const adapter = useMemo(() => structuredComparison(props.base.profile), [props.base.profile])
  return <CompareWorkspace {...props} key={props.base.profile} adapter={adapter} />
}

export function Compare(props: Props<Row, DocumentFile>) {
  return <CompareWorkspace {...props} adapter={systemComparison} />
}

export function TextCompare(props: Props<TextRow, TextCompareDocument>) {
  return <CompareWorkspace {...props} adapter={textComparison} />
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

function CompareWorkspace<R extends Identified, D extends NamedDocument<R>, G extends string>({
  base,
  rows,
  donor: inputDonor,
  open,
  apply,
  sourceChoices = [],
  chooseSource,
  busy = false,
  sourceLabel,
  adapter,
}: Props<R, D> & { adapter: ComparisonAdapter<R, D, G> }) {
  const t = useT()
  const donor = inputDonor && adapter.compatible(base, inputDonor) ? inputDonor : undefined
  const count = (n: number) => n.toLocaleString(t('ru-RU', 'en-US'))
  const [selected, setSelected] = useState<Set<R['id']>>(new Set())
  const [groups, setGroups] = useState<G[]>([...adapter.groups])
  const [q, setQ] = useState('')
  const [details, setDetails] = useState<DetailsSelection<R['id'], G>>()
  const [confirm, setConfirm] = useState(false)
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 640, rowHeight: defaultRowHeight })
  const scroll = useRef<HTMLDivElement>(null)
  const tableHead = useRef<HTMLDivElement>(null)
  const selectAll = useRef<HTMLInputElement>(null)
  const labels = adapter.labels(t)
  const differences = useMemo(
    () => (donor ? adapter.diff(rows, donor.rows, groups, base) : []),
    [donor, rows, groups, base, adapter],
  )
  const query = q.trim().toLocaleLowerCase()
  const filtered = useMemo(
    () =>
      !query
        ? differences
        : differences.filter((d) =>
            [
              displayRecordKey(d.id),
              ...(d.base ? adapter.searchFields(d.base) : []),
              ...(d.other ? adapter.searchFields(d.other) : []),
            ]
              .join(' ')
              .toLocaleLowerCase()
              .includes(query),
          ),
    [query, differences, adapter],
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

  function toggle(id: R['id']) {
    if (busy) return
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function changeGroup(k: G) {
    if (busy || (groups.includes(k) && groups.length === 1)) return
    setGroups(groups.includes(k) ? groups.filter((n) => n !== k) : [...groups, k])
    setSelected(new Set())
    setDetails(undefined)
  }

  const chooser = <ChoiceSelect choices={sourceChoices} choose={chooseSource} busy={busy} t={t} />
  const workspaceClass =
    'panel compare-workspace' + (adapter.keyKind ? ` compare-workspace--${adapter.keyKind}` : '')
  if (!donor)
    return (
      <section className={workspaceClass}>
        <div className="panelHead compare-topbar">
          <GitCompareArrows />
          <h2>{t('Сравнение файлов', 'Compare files')}</h2>
        </div>
        <div className="empty compare-empty-state">
          <ArrowLeftRight />
          <h2>{t('Выберите источник сравнения', 'Choose a comparison source')}</h2>
          <p>
            {adapter.keyKind === 'alias'
              ? t(
                  'Записи сопоставляются по точному имени команды. Несколько команд могут иметь один ID. Выборочно переносите поля из источника в рабочий файл.',
                  'Records are matched by the exact command alias. Multiple aliases may share an ID. Copy selected source fields to the working file.',
                )
              : adapter.keyKind === 'singleton'
                ? t(
                    'Сравнивается текст одного документа и его служебные поля.',
                    'Compare the single document and its service fields.',
                  )
                : adapter.keyKind === 'wideCompound' || adapter.keyKind === 'textKey'
                  ? t(
                      'Записи сопоставляются по полному составному ключу. Переносятся только поля выбранной записи.',
                      'Records are matched by the full composite key. Only selected record fields are transferred.',
                    )
                  : adapter.keyKind === 'compound'
                    ? t(
                        'Записи сопоставляются по ID и уровню умения. Из источника можно перенести выбранные поля в рабочий файл.',
                        'Records are matched by skill ID and level. Copy the selected fields from the source into the working file.',
                      )
                    : t(
                        'Записи сопоставляются по ID. Из источника можно выборочно перенести отличающиеся поля в рабочий файл.',
                        'Records are matched by ID. Copy the selected differing fields from the source into the working file.',
                      )}
          </p>
          {inputDonor && !donor && (
            <p className="warning">
              {t('Источник использует другую структуру записей.', 'Source uses a different record schema.')}
            </p>
          )}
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

  const fileLanguage = (name: string) =>
    name.match(/^[a-z][a-z0-9_]*-(e|ru)(?:[.-]|$)/i)?.[1]?.toLowerCase()
  const baseLanguage = fileLanguage(base.name)
  const donorLanguage = fileLanguage(donor.name)
  const crossLanguage = !!baseLanguage && !!donorLanguage && baseLanguage !== donorLanguage
  const detail = (item: RecordDifference<R, G>, group?: G) => setDetails({ id: item.id, group })

  return (
    <section className={workspaceClass}>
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
          {adapter.groups.map((k) => (
            <button
              type="button"
              key={k}
              className="outline"
              disabled={busy || adapter.groups.length === 1}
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
          aria-label={adapter.tableLabel(t)}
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
              {adapter.keyKind === 'alias'
                ? t('Команда', 'Command')
                : adapter.keyKind === 'singleton'
                  ? t('Документ', 'Document')
                  : adapter.keyKind === 'wideCompound' || adapter.keyKind === 'textKey'
                    ? t('Ключ записи', 'Record key')
                    : adapter.keyKind === 'compound'
                      ? t('ID : Уровень', 'ID : Level')
                      : adapter.keyKind === 'position'
                        ? t('Позиция', 'Position')
                        : 'ID'}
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
                        aria-label={
                          adapter.keyKind === 'singleton'
                            ? adapter.singletonLabel
                            : adapter.keyKind === 'textKey'
                              ? displayRecordKey(d.id)
                              : isAliasKey(d.id)
                                ? t('Команда', 'Command') + ' ' + displayRecordKey(d.id)
                                : 'ID ' + d.id
                        }
                        onChange={() => toggle(d.id)}
                        disabled={!d.other || busy}
                      />
                    </div>
                    <div className="compare-id-column" role="cell">
                      <button
                        type="button"
                        className="mono"
                        onClick={() => detail(d)}
                        aria-label={`${t('Различия', 'Differences')} · ${adapter.singletonLabel ?? keyDescription(d.id, t)}`}
                        title={`${t('Различия', 'Differences')} · ${adapter.singletonLabel ?? keyDescription(d.id, t)}`}
                      >
                        {adapter.singletonLabel ?? displayRecordKey(d.id)}
                      </button>
                    </div>
                    <div className="compare-side-column" role="cell">
                      <CompareSide
                        item={d}
                        side="base"
                        display={d.base ? adapter.sideDisplay(d, 'base', base, t) : undefined}
                        t={t}
                        recordTitle={
                          adapter.singletonLabel ??
                          (adapter.keyKind === 'textKey' ? displayRecordKey(d.id) : undefined)
                        }
                        onClick={() => detail(d)}
                      />
                    </div>
                    <span className="compare-row-separator" role="cell" aria-hidden="true" />
                    <div className="compare-side-column" role="cell">
                      <CompareSide
                        item={d}
                        side="other"
                        display={d.other ? adapter.sideDisplay(d, 'other', base, t) : undefined}
                        t={t}
                        recordTitle={
                          adapter.singletonLabel ??
                          (adapter.keyKind === 'textKey' ? displayRecordKey(d.id) : undefined)
                        }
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
                            aria-label={`${adapter.changeLabel?.(d, k, t) ?? labels[k]} · ${adapter.singletonLabel ?? keyDescription(d.id, t)}`}
                            title={`${adapter.changeLabel?.(d, k, t) ?? labels[k]} · ${adapter.singletonLabel ?? keyDescription(d.id, t)}`}
                            onClick={() => detail(d, k)}
                          >
                            {adapter.changeLabel?.(d, k, t) ?? labels[k]}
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
      {detailItem &&
        adapter.details(detailItem, base, donor, details?.group, () => setDetails(undefined), t)}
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
            {adapter.transferNote?.(groups, t) && (
              <p className="muted">{adapter.transferNote(groups, t)}</p>
            )}
            {crossLanguage && (adapter.transfersTranslation(groups) || chosen.some((d) => !d.base)) && (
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
                  const success = apply(adapter.merge(rows, chosen, base), chosen[0].id, chosen.length)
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
