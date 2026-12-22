import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Files, FileText, FilePlus2, ArrowUpRight, LoaderCircle } from 'lucide-react'
import { category, originals, prettySize, language, type Original } from './catalog.ts'
import { Query, AlertLine, useT } from './ui.tsx'

export type OriginalStatus = { name: string; file?: File; error?: string }
interface Props {
  item: Original
  status?: OriginalStatus
  select: (s: string) => void
  pick: () => void
  create: () => void
  edit: () => void
  busy: boolean
}

export function Library({ item, status, select, pick, create, edit, busy }: Props) {
  const t = useT(),
    [q, setQ] = useState(''),
    [locale, setLocale] = useState('')
  const active = status?.name === item.name ? status : undefined
  const filtered = originals.filter(
    (o) =>
      (!locale || language(o.name) === locale) &&
      [o.name, category(o.name, t)].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  const list = useRef<HTMLDivElement>(null)
  const current = useRef(item.name)
  useEffect(() => {
    if (item.name !== current.current) {
      current.current = item.name
      if (!filtered.find((o) => o.name === item.name)) {
        setQ('')
        setLocale('')
      }
    }
  }, [item.name, filtered])
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [item.name])
  return (
    <>
      <section className="panel fileList" aria-label={t('Оригиналы', 'Originals')}>
        <div className="toolbar">
          <Query
            id="catalog-search"
            value={q}
            onChange={setQ}
            onSubmit={() => {
              if (filtered[0]) select(filtered[0].name)
            }}
          />
          <div className="segments">
            {['', ...new Set(originals.map((o) => language(o.name)))].map((v) => (
              <button key={v} aria-pressed={v === locale} onClick={() => setLocale(v)}>
                {v || t('Все', 'All')}
              </button>
            ))}
          </div>
        </div>
        <div className="catalogGrid catalogHead">
          <span>
            {t('Файл', 'File')} · {filtered.length}
          </span>
          <span>{t('Категория', 'Category')}</span>
          <span>{t('Язык', 'Lang')}</span>
          <span>{t('Размер', 'Size')}</span>
        </div>
        <div className="fileScroller" ref={list}>
          {filtered.map((f) => (
            <button
              key={f.name}
              className="catalogGrid"
              aria-pressed={f.name === item.name}
              onClick={() => select(f.name)}
            >
              <span>
                <FileText />
                {f.name}
              </span>
              <span>{category(f.name, t)}</span>
              <span>{language(f.name)}</span>
              <span>{prettySize(f.bytes)}</span>
            </button>
          ))}
          {!filtered.length && (
            <div className="empty">
              <Files />
              {t('Совпадений нет', 'No results')}
            </div>
          )}
        </div>
      </section>
      <section className="panel sourcePane" aria-label={t('Выбранный файл', 'Selected file')}>
        <div className="panelHead">
          <FileText />
          <h2>{item.name}</h2>
          <span className="spacer" />
          <span className="quiet">{language(item.name)}</span>
        </div>
        <div className="sourceScroll">
          <div className="sourceLine">
            <b>{category(item.name, t)}</b>
            <span>{prettySize(item.bytes)}</span>
          </div>
          {item.tag === 'Lineage2Ver413' && (
            <p className="muted">{t('Стандартный контейнер', 'Standard container')} · Lineage2Ver413</p>
          )}
          {!active && (
            <p className="inline">
              <LoaderCircle />
              {t('Загрузка…', 'Loading…')}
            </p>
          )}
          {active?.error && <AlertLine msg={active.error} />}
          {active?.file && (
            <p className="verified">
              <CheckCircle2 />
              {t('Оригинал из каталога проверен', 'Catalog original verified')}
            </p>
          )}
          <div className="quickActions">
            <button className="primary" disabled={!active?.file || busy} onClick={edit}>
              <FileText />
              {t('Редактировать оригинал', 'Edit original')}
            </button>
            <button className="outline" onClick={pick} disabled={busy}>
              <ArrowUpRight />
              {t('Открыть таблицу', 'Open table')}
            </button>
            <button className="plain" onClick={create}>
              <FilePlus2 />
              {t('Создать документ', 'New document')}
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
