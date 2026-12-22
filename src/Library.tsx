import { useState } from 'react'
import { Files, FileText, FilePlus2, FileUp, ShieldCheck } from 'lucide-react'
import { category, supportedFiles, language, type SupportedFile } from './catalog.ts'
import { SCRYDE_DAT_CONTAINER } from './documents.ts'
import { profileLabel } from './profiles.ts'
import { Query, useT } from './ui.tsx'

interface Props {
  item: SupportedFile
  select: (s: string) => void
  pick: () => void
  create: () => void
  busy: boolean
}

export function Library({ item, select, pick, create, busy }: Props) {
  const t = useT(),
    [q, setQ] = useState(''),
    [locale, setLocale] = useState('')
  const filtered = supportedFiles.filter(
    (o) =>
      (!locale || language(o.name) === locale) &&
      [o.name, category(o.name, t)].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <>
      <section className="panel fileList" aria-label={t('Поддерживаемые DAT', 'Supported DAT files')}>
        <div className="supportedHeading">
          <h2>{t('Поддерживаемые DAT', 'Supported DAT files')}</h2>
          <span>{supportedFiles.length}</span>
        </div>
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
            {['', 'EN', 'RU', '—'].map((v) => (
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
        </div>
        <div className="fileScroller">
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
      <section className="panel sourcePane" aria-label={t('Начало работы', 'Getting started')}>
        <div className="sourceScroll">
          <div className="buildBadge">
            <i className="dot" />
            <strong>Scryde High Five</strong>
            <code>{SCRYDE_DAT_CONTAINER}</code>
          </div>
          <div className="localOpen">
            <div className="localOpenIcon">
              <FileUp />
            </div>
            <h2>{t('Откройте DAT-файл', 'Open a DAT file')}</h2>
            <p>
              {t(
                'Выберите файл на компьютере или перетащите его в окно. Тип таблицы определяется при открытии.',
                'Choose a file on your computer or drop it here. The table type is identified on import.',
              )}
            </p>
            <button className="primary" onClick={pick} disabled={busy}>
              <FileUp />
              {t('Открыть локальный DAT', 'Open local DAT')}
            </button>
            <span className="quiet localOpenFormats">DAT · JSON · TXT/TSV</span>
          </div>
          <div className="sourceSelection">
            <div className="sourceLine">
              <span>{t('Выбранный формат', 'Selected format')}</span>
              <span className="quiet">{language(item.name)}</span>
            </div>
            <div className="selectedType">
              <FileText />
              <div>
                <h3>{item.name}</h3>
                <span>{profileLabel(item.profile, t)}</span>
              </div>
            </div>
            <button className="outline" onClick={create} disabled={busy}>
              <FilePlus2 />
              {t('Создать документ', 'New document')}
            </button>
          </div>
          <div className="localPrivacy">
            <ShieldCheck />
            <p>
              {t(
                'Файлы остаются на вашем устройстве. В списке представлены только поддерживаемые форматы, а не файлы игрового клиента.',
                'Files stay on your device. The list describes supported formats, not stored game client files.',
              )}
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
