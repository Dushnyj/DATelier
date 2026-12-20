import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  FilePlus2,
  FileText,
  GitCompareArrows,
  Check,
  Rows3,
} from 'lucide-react'
import { allSets, color, diff, merge, sets, type Row, type SetName, type Difference } from './model.ts'
import type { DocumentFile } from './files.ts'
import { Modal, Query, Pager, useT } from './ui.tsx'

interface Props {
  base: DocumentFile
  rows: Row[]
  donor?: DocumentFile
  open: () => void
  apply: (rows: Row[], id: number, n: number) => void
}
function Details({ item, close }: { item: Difference; close: () => void }) {
  const t = useT()
  return (
    <Modal title={t('Различия', 'Differences') + ' · #' + item.id} onClose={close} variant="library">
      <div className="changes">
        <div>
          <b>{t('Поле', 'Field')}</b>
          <b>{t('Рабочий файл', 'Working file')}</b>
          <b>{t('Второй файл', 'Second file')}</b>
        </div>
        {item.changes
          .flatMap((g) => [...sets[g]])
          .filter((k) => item.base?.[k] !== item.other?.[k])
          .map((k) => (
            <div key={k}>
              <small>{k}</small>
              <span>{item.base?.[k] ?? '—'}</span>
              <span>{item.other?.[k] ?? '—'}</span>
            </div>
          ))}
      </div>
    </Modal>
  )
}
export function Compare({ base, rows, donor, open, apply }: Props) {
  const t = useT()
  const [selected, setSelected] = useState<Set<number>>(new Set()),
    [groups, setGroups] = useState<SetName[]>([...allSets])
  const [q, setQ] = useState(''),
    [page, setPage] = useState(0),
    [details, setDetails] = useState<Difference>(),
    [confirm, setConfirm] = useState(false)
  const labels = {
    chat: t('Чат', 'Chat'),
    screen: t('Экран', 'Screen'),
    paint: t('Цвет', 'Color'),
    sound: t('Звук', 'Sound'),
    meta: t('Параметры', 'Parameters'),
  }
  const differences = useMemo(() => (donor ? diff(rows, donor.rows, groups) : []), [donor, rows, groups])
  const filtered = useMemo(
    () =>
      differences.filter((d) =>
        [d.id, d.base?.message, d.other?.message, d.base?.subMessage, d.other?.subMessage]
          .join(' ')
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      ),
    [q, differences],
  )
  const allowed = filtered.filter((d) => d.other),
    chosen = allowed.filter((d) => selected.has(d.id))
  const per = 40,
    total = Math.max(1, Math.ceil(filtered.length / per)),
    p = Math.min(total - 1, page)
  useEffect(() => {
    setSelected(new Set())
    setQ('')
    setPage(0)
  }, [donor])
  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  if (!donor)
    return (
      <section className="panel comparison">
        <div className="panelHead">
          <GitCompareArrows />
          <h2>{t('Сравнение файлов', 'Compare files')}</h2>
        </div>
        <div className="empty compareEmpty">
          <ArrowLeftRight />
          <h2>{t('Выберите второй файл', 'Choose a second file')}</h2>
          <p>
            {t(
              'Сопоставим сообщения по ID. Вы сможете перенести только нужные изменения в рабочий файл.',
              'Match messages by ID and choose which changes to copy into the working file.',
            )}
          </p>
          <span className="inline">
            <FileText />
            {base.name} · {rows.length}
          </span>
          <button className="primary" onClick={open}>
            <FilePlus2 />
            {t('Открыть второй файл', 'Open second file')}
          </button>
        </div>
      </section>
    )
  return (
    <section className="panel comparison">
      <div className="panelHead">
        <GitCompareArrows />
        <h2>{t('Сравнение', 'Compare')}</h2>
        <div className="spacer" />
        <button className="outline" onClick={open}>
          {t('Другой файл', 'Replace file')}
        </button>
      </div>
      <div className="compareControls">
        <Query
          id="list-query"
          value={q}
          onChange={(v) => {
            setQ(v)
            setPage(0)
            setSelected(new Set())
          }}
        />
        <div className="groupBtns">
          {allSets.map((k) => (
            <button
              key={k}
              className="outline"
              aria-pressed={groups.includes(k)}
              onClick={() => {
                if (groups.includes(k) && groups.length === 1) return
                setGroups(groups.includes(k) ? groups.filter((n) => n !== k) : [...groups, k])
                setPage(0)
                setSelected(new Set())
              }}
            >
              {groups.includes(k) && <Check />}
              {labels[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="comparisonHeader compareGrid">
        <input
          type="checkbox"
          aria-label={t('Выбрать все найденные', 'Select all matches')}
          checked={allowed.length > 0 && chosen.length === allowed.length}
          disabled={!allowed.length}
          onChange={(e) => setSelected(e.target.checked ? new Set(allowed.map((d) => d.id)) : new Set())}
        />
        <span>ID</span>
        <strong>
          {base.name}
          <small>{t('Рабочий файл', 'Working file')}</small>
        </strong>
        <ArrowLeft />
        <strong>
          {donor.name}
          <small>{t('Источник', 'Source')}</small>
        </strong>
        <span>{t('Различия', 'Differences')}</span>
      </div>
      <div className="deltaList" key={p + ':' + q}>
        {filtered.slice(p * per, (p + 1) * per).map((d) => (
          <div className="compareGrid delta" key={d.id} data-selected={selected.has(d.id)}>
            <input
              type="checkbox"
              checked={selected.has(d.id)}
              aria-label={'ID ' + d.id}
              onChange={() => toggle(d.id)}
              disabled={!d.other}
            />
            <button className="mono" onClick={() => setDetails(d)}>
              {d.id}
            </button>
            {[d.base, d.other].map((row, idx) => (
              <button className="compareCell" key={idx} onClick={() => setDetails(d)}>
                {row ? (
                  <>
                    <i className="swatch" style={{ backgroundColor: color(row) }} />
                    <span>{row.message || row.subMessage || '—'}</span>
                  </>
                ) : (
                  '—'
                )}
              </button>
            ))}
            <button className="summary" onClick={() => setDetails(d)}>
              {!d.base
                ? t('Новая строка', 'New record')
                : !d.other
                  ? t('Только в рабочем', 'Working only')
                  : d.changes.map((k) => labels[k]).join(', ')}
            </button>
          </div>
        ))}
        {!filtered.length && (
          <div className="empty">
            <Rows3 />
            <h3>
              {q
                ? t('Нет совпадений', 'No matches')
                : t('Выбранные поля совпадают', 'Selected fields match')}
            </h3>
          </div>
        )}
      </div>
      <div className="compareFooter">
        <Pager
          page={p}
          total={total}
          setPage={setPage}
          text={t('Различий: ', 'Differences: ') + filtered.length}
        />
        <button className="primary" disabled={!chosen.length} onClick={() => setConfirm(true)}>
          <ArrowLeft />
          {t('Перенести', 'Transfer')} ({chosen.length})
        </button>
      </div>
      {details && <Details item={details} close={() => setDetails(undefined)} />}
      {confirm && (
        <Modal title={t('Перенести изменения?', 'Transfer changes?')} onClose={() => setConfirm(false)}>
          <div className="dialogBody">
            <p>
              {donor.name} → {base.name}
            </p>
            <p>
              {t('Выбрано строк: ', 'Selected records: ')}
              {chosen.length}. {t('Поля: ', 'Fields: ')}
              {groups.map((g) => labels[g]).join(', ')}.
            </p>
            <p className="muted">
              {t(
                'Новые строки будут скопированы полностью. Строки, отсутствующие в источнике, не удаляются. Действие можно отменить.',
                'New records are copied in full. Records missing in the source will not be deleted. You can undo this operation.',
              )}
            </p>
            <div className="actions">
              <button className="outline" onClick={() => setConfirm(false)}>
                {t('Отмена', 'Cancel')}
              </button>
              <button
                className="primary"
                onClick={() => {
                  apply(merge(rows, chosen), chosen[0].id, chosen.length)
                  setSelected(new Set())
                  setConfirm(false)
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
