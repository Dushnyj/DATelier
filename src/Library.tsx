import { FilePlus2, FolderOpen, LoaderCircle, ShieldCheck } from 'lucide-react'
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
    <section className="sourcePane startCard" aria-label={t('Начало работы', 'Getting started')} aria-busy={busy}>
      <div className="startDesk">
        <div className="localOpen">
          <h1>{t('Откройте DAT-файл', 'Open a DAT file')}</h1>
          <p id="file-guide">
            {t(
              'Перетащите файл в окно или выберите его на устройстве. Тип таблицы определится автоматически.',
              'Drop a file anywhere in the window or select one from your device. The table type is detected automatically.',
            )}
          </p>
          <button
            className="primary"
            onClick={pick}
            disabled={busy}
            aria-describedby="file-guide"
            aria-keyshortcuts="Control+O Meta+O"
          >
            {busy ? <LoaderCircle className="spinning" /> : <FolderOpen />}
            {busy ? t('Чтение файла…', 'Reading file…') : t('Открыть локальный DAT', 'Open local DAT')}
          </button>
          <span className="localOpenFormats">DAT · JSON · TXT · TSV</span>
        </div>
        <div className="startAlternative">
          <h2>{t('Библиотека таблиц', 'Table library')}</h2>
          <p id="create-guide">
            {t(
              `Создайте копию одной из ${originalFiles.length} таблиц или начните с пустой.`,
              `Make a copy of one of ${originalFiles.length} original tables or start with an empty one.`,
            )}
          </p>
          <button className="outline" onClick={create} disabled={busy} aria-describedby="create-guide">
            <FilePlus2 />
            {t('Создать документ', 'New document')}
          </button>
        </div>
      </div>
      <div className="localPrivacy">
        <ShieldCheck />
        <p>
          {t(
            'Файлы обрабатываются в браузере и не отправляются на сервер.',
            'Your files are processed in the browser and never uploaded.',
          )}
        </p>
      </div>
    </section>
  )
}
