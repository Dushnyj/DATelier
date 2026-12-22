import { FilePlus2, FileUp, LoaderCircle, ShieldCheck } from 'lucide-react'
import { SCRYDE_DAT_CONTAINER } from './documents.ts'
import { originalFiles } from './catalog.ts'
import { useT } from './ui.tsx'

interface Props {
  pick: () => void
  create: () => void
  busy: boolean
}

/** The home screen is independent of the catalog: local files need no preselection. */
export function Library({ pick, create, busy }: Props) {
  const t = useT()
  return (
    <section className="sourcePane startCard" aria-label={t('Начало работы', 'Getting started')}>
      <div className="buildBadge">
        <i className="dot" />
        <strong>Scryde High Five</strong>
        <code>{SCRYDE_DAT_CONTAINER}</code>
      </div>
      <div className="localOpen" aria-busy={busy}>
        <div className="localOpenIcon">{busy ? <LoaderCircle className="spinning" /> : <FileUp />}</div>
        <h2>{t('Откройте DAT-файл', 'Open a DAT file')}</h2>
        <p>
          {t(
            'Выберите файл на компьютере или перетащите его в окно браузера. Тип таблицы определяется автоматически.',
            'Choose a file on your computer or drop it anywhere in the browser. The table type is detected automatically.',
          )}
        </p>
        <button className="primary" onClick={pick} disabled={busy}>
          <FileUp />
          {busy ? t('Чтение файла…', 'Reading file…') : t('Открыть локальный DAT', 'Open local DAT')}
        </button>
        <span className="quiet localOpenFormats">DAT · JSON · TXT/TSV</span>
      </div>
      <div className="startAlternative">
        <div className="alternativeIcon">
          <FilePlus2 />
        </div>
        <div className="alternativeCopy">
          <h3>{t('Начните с нового документа', 'Start a new document')}</h3>
          <p>
            {t(
              `${originalFiles.length} исходных таблиц или пустой документ`,
              `${originalFiles.length} original tables or an empty document`,
            )}
          </p>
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
            'Ваши файлы остаются на устройстве. Все правки выполняются локально, в браузере.',
            'Your files stay on your device. All edits happen locally in your browser.',
          )}
        </p>
      </div>
    </section>
  )
}
