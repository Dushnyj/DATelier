import { useRef, useState } from 'react'
import { Download, TriangleAlert } from 'lucide-react'
import {
  blank,
  defaultMessageMode,
  isFlame,
  layoutLabel,
  missingTokens,
  u32,
  type Row,
  type Format,
} from './model.ts'
import { AlertLine, Dropdown, Modal, useT } from './ui.tsx'
import { makeFile, filename, type DocumentFile } from './files.ts'
import { download } from './catalog.ts'

type Close = { close: () => void }
export function NewFile({
  close,
  empty,
  initialName,
}: { initialName: string; empty: (d: DocumentFile) => void } & Close) {
  const t = useT(),
    [name, setName] = useState(initialName)
  return (
    <Modal title={t('Новый документ', 'New document')} onClose={close}>
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim())
            empty({
              name: filename(name.trim(), 'dat'),
              rows: [],
              format: 'dat',
              layout: 'Interlude',
              container: 'GamekitData413',
            })
        }}
      >
        <label className="field">
          {t('Имя файла', 'Filename')}
          <input type="text" autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>{t('Формат файла', 'File format')}</span>
          <div className="newProfile">
            <strong>{layoutLabel('Interlude')}</strong>
            <span>GamekitData413</span>
          </div>
        </div>
        <div className="actions">
          <button type="button" className="outline" onClick={close}>
            {t('Отмена', 'Cancel')}
          </button>
          <button type="submit" className="primary" disabled={!name.trim()}>
            {t('Создать', 'Create')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function ExportDialog({
  doc,
  rows,
  baseline,
  close,
  done,
}: { doc: DocumentFile; rows: Row[]; baseline: Map<number, Row>; done: () => void } & Close) {
  const t = useT(),
    [format, setFormat] = useState<Format>(doc.format === 'txt' ? 'dat' : doc.format)
  const [name, setName] = useState(doc.name.replace(/\.[^.]+$/, '') + '-edited')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const warnings = rows.filter((r) => missingTokens(baseline.get(r.id), r).length)
  const options: [Format, string][] = [
    [
      'dat',
      doc.container === 'GamekitData413'
        ? 'DAT · GamekitData413'
        : t('DAT · открытый SystemMsg', 'DAT · plain SystemMsg'),
    ],
    ['json', t('JSON · проект DATelier', 'JSON · DATelier project')],
  ]
  if (!isFlame(doc.layout)) options.splice(1, 0, ['txt', 'TXT · FileEdit (TSV)'])
  async function save() {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError('')
    try {
      if (!name.trim() || /[<>:"/\\|?*]/.test(name))
        throw Error(t('Укажите корректное имя файла.', 'Enter a valid filename.'))
      const bytes = await makeFile(doc, rows, format, t)
      const file = name.trim().replace(/\.(dat|txt|tsv|json)$/i, '') + '.' + format
      download(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }), file)
      done()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }
  return (
    <Modal
      title={t('Экспорт', 'Export')}
      onClose={() => {
        if (!inFlight.current) close()
      }}
    >
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="field">
          {t('Имя файла', 'Filename')}
          <div className="suffix">
            <input
              required
              type="text"
              maxLength={170}
              disabled={saving}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <span>.{format}</span>
          </div>
        </label>
        <Dropdown
          value={format}
          onChange={(s) => setFormat(s as Format)}
          label={t('Формат', 'Format')}
          options={options}
          disabled={saving}
        />
        <p className="muted">
          {format === 'dat'
            ? doc.container === 'GamekitData413'
              ? t(
                  'Клиентский DAT GamekitData413. Записи будут упакованы и зашифрованы при скачивании.',
                  'GamekitData413 client DAT. Records are packed and encoded when downloaded.',
                )
              : t(
                  'Открытый двоичный SystemMsg. Это не клиентский формат GamekitData413.',
                  'Plain binary SystemMsg. This is not the client’s GamekitData413 format.',
                )
            : format === 'txt'
              ? t(
                  '17 столбцов, разделитель — табуляция. Сохраняются служебные поля и кодировки строк.',
                  '17 tab-separated columns, preserving service fields and string modes.',
                )
              : t(
                  'Документ со всеми полями для повторного открытия в DATelier.',
                  'All fields are preserved for reopening in DATelier.',
                )}
        </p>
        {warnings.length > 0 && (
          <div className="warning">
            <TriangleAlert />
            {t('Удалены переменные в строках: ', 'Removed variables in: ')}
            {warnings
              .slice(0, 8)
              .map((r) => '#' + r.id)
              .join(', ')}
            {warnings.length > 8 ? '…' : ''}
          </div>
        )}
        <AlertLine msg={error} />
        <div className="actions">
          <span className="muted">
            {t('Записей: ', 'Records: ')}
            {rows.length}
          </span>
          <button className="primary" type="submit" disabled={saving}>
            <Download />
            {saving ? t('Подготовка…', 'Preparing…') : t('Скачать', 'Download')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function RowDialog({
  close,
  existing,
  documentName,
  from,
  submit,
}: { existing: Row[]; documentName: string; from?: Row; submit: (r: Row) => void } & Close) {
  const t = useT()
  const [id, change] = useState(() => String(existing.reduce((a, r) => Math.max(a, r.id + 1), 1)))
  const error =
    !/^\d+$/.test(id) || !u32(+id)
      ? t('Введите целый ID от 0 до 4294967295.', 'Enter an integer from 0 to 4294967295.')
      : existing.some((r) => r.id === +id)
        ? t('Такой ID уже существует.', 'This ID already exists.')
        : ''
  return (
    <Modal
      title={
        from ? t('Дублировать сообщение', 'Duplicate message') : t('Добавить сообщение', 'Add message')
      }
      onClose={close}
    >
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error)
            submit(
              from
                ? { ...from, id: +id }
                : { ...blank(+id), messageMode: defaultMessageMode(existing, documentName) },
            )
        }}
      >
        <label className="field">
          ID
          <input
            autoFocus
            type="text"
            inputMode="numeric"
            value={id}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <AlertLine msg={error} />
        <div className="actions">
          <button className="outline" type="button" onClick={close}>
            {t('Отмена', 'Cancel')}
          </button>
          <button className="primary" disabled={!!error}>
            {t('Добавить', 'Add')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Help({ close }: Close) {
  const t = useT()
  return (
    <Modal title={t('Справка', 'Help') + ' · DATelier'} onClose={close}>
      <div className="dialogBody help">
        <h3>SystemMsg · Scryde High Five</h3>
        <p>
          {t(
            'Редактор в первую очередь адаптирован под Scryde High Five. Это независимый проект. Все операции происходят в браузере.',
            'This independent editor is designed primarily for Scryde High Five. All operations run in your browser.',
          )}
        </p>
        <h4>{t('Как начать', 'Getting started')}</h4>
        <p>
          {t(
            'Нажмите «Открыть файл» или перетащите таблицу на страницу. Переключайтесь между документами в верхнем списке: у каждого своя история правок. В предпросмотре можно задать значения $s1 и $c1, не меняя текст записи.',
            'Open a file or drop a table onto this page. Switch between documents at the top; each has its own edit history. Preview values for $s1 and $c1 without editing the original tokens.',
          )}
        </p>
        <p>
          {t(
            'SystemMsg GamekitData413 расшифровывается при открытии и зашифровывается при экспорте в DAT. Также доступны открытые DAT, таблицы TXT/TSV и JSON. Исходные файлы в библиотеке не изменяются.',
            'SystemMsg GamekitData413 is decoded on open and encoded on DAT export. Plain DAT, TXT/TSV and JSON are also supported. Library originals stay unchanged.',
          )}
        </p>
        <p>
          {t(
            'Для переноса выберите второй документ того же профиля. Строки сопоставляются по ID, не по номеру строки.',
            'Compare with a second document of the same layout. Records are matched by ID, not their order.',
          )}
        </p>
        <p>
          {t(
            'Не забудьте экспортировать документ перед закрытием. Файлы не отправляются на сервер и не остаются в хранилище браузера.',
            'Export before closing. Files are not uploaded or persisted in browser storage.',
          )}
        </p>
        {[
          [t('Выбор файла', 'Switch file'), 'Ctrl P'],
          [t('Поиск', 'Search'), 'Ctrl K'],
          [t('Открыть', 'Open'), 'Ctrl O'],
          [t('Экспорт', 'Export'), 'Ctrl S'],
          [t('Отменить / повторить', 'Undo / redo'), 'Ctrl Z / Ctrl Y'],
        ].map(([label, key]) => (
          <div key={key} className="shortcut">
            {label}
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  )
}
