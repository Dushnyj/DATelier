import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, MonitorOff, Play } from 'lucide-react'
import { allSets, color, type Difference, type Layout, type Row, type SetName } from './model.ts'
import {
  comparisonLabels,
  comparisonPosition,
  comparisonPositionPlacement,
  presentDifferences,
  type ComparisonValue,
  type ComparisonField,
} from './comparePresentation.ts'
import { displayRecordKey, type RecordDifference, type Identified } from './recordComparison.ts'
import { Modal, useT } from './ui.tsx'
import { screenPreviewAnimation, screenPreviewTimeout } from './screenSettings.ts'
import './compare-details.css'

interface Props {
  item: Difference
  baseName: string
  donorName: string
  layout?: Layout
  initialGroup?: SetName
  close: () => void
}

function FieldValue({ value, side }: { value: ComparisonValue; side: 'base' | 'other' }) {
  return (
    <td data-side={side} className={'diffDetailValue' + (value.state ? ' ' + value.state : '')}>
      <div className="diffDetailValueLine">
        {value.swatch && (
          <i className="diffDetailSwatch" style={{ backgroundColor: value.swatch }} aria-hidden />
        )}
        <span className={value.swatch ? 'mono' : undefined}>{value.text}</span>
      </div>
      {value.detail && <small>{value.detail}</small>}
    </td>
  )
}

function MiniScreen({ row, side, play }: { row?: Row; side: 'base' | 'other'; play: number }) {
  const t = useT()
  const role = side === 'base' ? t('Рабочий файл', 'Working file') : t('Источник', 'Source')
  const text = row ? (row.subMessage || row.message).replaceAll('\\n', '\n') : ''
  const enabled = !!row && row.position > 0 && row.position <= 8
  const [endedPlay, setEndedPlay] = useState(0)
  const ended = play > 0 && endedPlay === play
  useEffect(() => {
    if (play <= 0 || !row || !enabled || !text) return
    const timer = setTimeout(() => setEndedPlay(play), screenPreviewTimeout(row.duration))
    return () => clearTimeout(timer)
  }, [play, row, enabled, text])
  const status = !row
    ? t('Запись отсутствует', 'Record absent')
    : !row.position
      ? t('Не выводится на экран', 'Not displayed on screen')
      : !enabled
        ? comparisonPosition(row.position, t)
        : ended
          ? t('Показ окончен', 'Display ended')
          : t('Нет текста на экране', 'No screen text')
  return (
    <figure data-preview-side={side} className="diffMiniPreview" aria-label={role}>
      <figcaption>
        <strong>{role}</strong>
        <small>
          {row ? comparisonPosition(row.position, t) : t('Запись отсутствует', 'Record absent')}
        </small>
      </figcaption>
      <div
        className="diffMiniScene"
        style={{ placeItems: enabled ? comparisonPositionPlacement(row.position) : 'center center' }}
      >
        {enabled && text && row && !ended ? (
          <div
            key={play}
            className={'diffMiniMessage' + (play > 0 ? ' playOnce' : '')}
            style={{
              color: color(row),
              opacity: row.opacity / 255,
              animationDuration: screenPreviewAnimation(row.speed),
            }}
          >
            {row.head === 1 && (
              <div className="diffMiniOrnament" aria-hidden>
                ✦
              </div>
            )}
            <span>{text}</span>
          </div>
        ) : (
          <div className="diffMiniStatus">
            <MonitorOff aria-hidden />
            {status}
          </div>
        )}
      </div>
      <div className="diffMiniChat">
        <small>{t('Чат', 'Chat')}</small>
        <span style={row ? { color: color(row) } : undefined}>
          {row
            ? row.message.replaceAll('\\n', '\n') || t('Пусто', 'Empty')
            : t('Запись отсутствует', 'Record absent')}
        </span>
      </div>
    </figure>
  )
}

type DetailField<G extends string> = Omit<ComparisonField, 'group'> & { group: G }

type SharedProps<G extends string> = {
  item: RecordDifference<Identified, G>
  baseName: string
  donorName: string
  groups: G[]
  labels: Record<G, string>
  fields: DetailField<G>[]
  initialGroup?: G
  recordTitle?: string
  close: () => void
  preview?: (fields: DetailField<G>[], play: number, setPlay: (n: number) => void) => ReactNode
}

/** Shared source/target labels, field groups and full value table across DAT schemas. */
export function SharedCompareDetails<G extends string>({
  item,
  baseName,
  donorName,
  groups: groupOrder,
  labels,
  fields,
  initialGroup,
  recordTitle,
  close,
  preview,
}: SharedProps<G>) {
  const t = useT()
  const groups = groupOrder.filter((group) => fields.some((field) => field.group === group))
  const [scope, setScope] = useState<G | 'all'>(
    initialGroup && groups.includes(initialGroup) ? initialGroup : 'all',
  )
  const [play, setPlay] = useState(0)
  const body = useRef<HTMLDivElement>(null)
  const chooseGroup = (group: G | 'all') => {
    setScope(group)
    setPlay(0)
    if (body.current) body.current.scrollTop = 0
  }
  const visible = fields.filter((field) => scope === 'all' || scope === field.group)
  return (
    <Modal
      title={
        t('Различия', 'Differences') +
        ' · ' +
        (recordTitle ??
          (typeof item.id === 'string' && item.id.startsWith('@') ? t('команда', 'command') + ' ' : '#') +
            displayRecordKey(item.id))
      }
      onClose={close}
      variant="compareDetailsDialog"
    >
      <div className="diffDetailsTop">
        <div className="diffDetailSources">
          <div className="diffDetailSource base">
            <span>{t('Рабочий файл', 'Working file')}</span>
            <strong title={baseName}>{baseName}</strong>
            <small>{t('До переноса · слева', 'Before transfer · left')}</small>
          </div>
          <ArrowLeft
            className="diffDetailArrow"
            aria-label={t('Источник → рабочий файл', 'Source → working file')}
            role="img"
          />
          <div className="diffDetailSource other">
            <span>{t('Источник', 'Source')}</span>
            <strong title={donorName}>{donorName}</strong>
            <small>{t('Значения для переноса · справа', 'Values to copy · right')}</small>
          </div>
        </div>
        {!item.base && (
          <p className="diffPresenceNote">
            {t(
              'Запись существует только в источнике. При переносе копируется целиком.',
              'The record exists only in the source. It is copied in full when transferred.',
            )}
          </p>
        )}
        {!item.other && (
          <p className="diffPresenceNote">
            {t(
              'Запись существует только в рабочем файле. Перенос её не удалит.',
              'The record exists only in the working file. Transfer does not delete it.',
            )}
          </p>
        )}
        <div className="diffDetailTabs" role="group" aria-label={t('Группы различий', 'Difference groups')}>
          <button
            type="button"
            className="outline"
            aria-pressed={scope === 'all'}
            onClick={() => chooseGroup('all')}
          >
            {t('Все', 'All')} <small aria-hidden>{fields.length}</small>
          </button>
          {groups.map((group) => (
            <button
              type="button"
              className="outline"
              aria-pressed={scope === group}
              key={group}
              onClick={() => chooseGroup(group)}
            >
              {labels[group]}{' '}
              <small aria-hidden>{fields.filter((field) => field.group === group).length}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="diffDetailsBody" ref={body}>
        {preview?.(visible, play, setPlay)}
        <table className="diffDetailsTable">
          <colgroup>
            <col className="labelCol" />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t('Поле', 'Field')}</th>
              <th scope="col">{t('Текущее значение', 'Current value')}</th>
              <th scope="col">{t('Значение источника', 'Source value')}</th>
            </tr>
          </thead>
          {groups
            .filter((group) => visible.some((field) => field.group === group))
            .map((group) => (
              <tbody key={group}>
                {scope === 'all' && (
                  <tr className="diffDetailsSection">
                    <th colSpan={3} scope="rowgroup">
                      {labels[group]}
                    </th>
                  </tr>
                )}
                {visible
                  .filter((field) => field.group === group)
                  .map((field) => (
                    <tr key={field.key} data-field={field.key}>
                      <th scope="row">{field.label}</th>
                      <FieldValue value={field.base} side="base" />
                      <FieldValue value={field.other} side="other" />
                    </tr>
                  ))}
              </tbody>
            ))}
        </table>
        {!visible.length && <p className="diffPresenceNote">{t('Различий нет', 'No differences')}</p>}
      </div>
    </Modal>
  )
}

export function CompareDetails({ layout = 'Interlude', ...props }: Props) {
  const t = useT()
  const { item } = props
  const canPlay = [item.base, item.other].some(
    (row) => row && row.position > 0 && (row.subMessage || row.message),
  )
  return (
    <SharedCompareDetails
      {...props}
      fields={presentDifferences(item, t, layout)}
      groups={allSets}
      labels={comparisonLabels(t)}
      preview={(visible, play, setPlay) =>
        visible.some((field) => field.group === 'screen' || field.group === 'paint') && (
          <section
            aria-label={t('Предпросмотр различий', 'Difference preview')}
            className="diffDetailPreviewSection"
          >
            <header>
              <h3>{t('Предпросмотр различий', 'Difference preview')}</h3>
              <small>
                {t(
                  'Условный показ всей записи, включая оформление',
                  'Illustrative preview of the entire record, including appearance',
                )}
              </small>
              <button
                type="button"
                className="outline diffReplay"
                disabled={!canPlay}
                onClick={() => setPlay(Date.now())}
              >
                <Play /> {t('Повторить показ', 'Replay previews')}
              </button>
            </header>
            <div className="diffDetailPreviewGrid">
              <MiniScreen row={item.base} side="base" play={play} />
              <MiniScreen row={item.other} side="other" play={play} />
            </div>
          </section>
        )
      }
    />
  )
}
