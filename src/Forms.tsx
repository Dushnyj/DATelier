import { useMemo, useRef, useState } from 'react'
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
import type { EncodeProgress } from './gamekit413.ts'
import { filename } from './files.ts'
import {
  createDocument,
  documentProfile,
  makeDocument,
  type EditableDocument,
  type ExportSource,
} from './documents.ts'
import { originalNames, profileForFilename, profileLabel, type ProfileId } from './profiles.ts'
import { blankTextRow, type TextRow } from './textTable.ts'
import {
  getStructuredProfile,
  isStructuredProfile,
  type StructuredProfileId,
} from './structuredProfiles.ts'
import {
  createStructuredRow,
  structuredText,
  validateStructuredRow,
  type StructuredRow,
} from './structuredTable.ts'
import { download, unsupportedOriginalName } from './catalog.ts'

type Close = { close: () => void }
export function ImportProfile({
  name,
  candidates,
  preferred,
  close,
  submit,
}: {
  name: string
  candidates: ProfileId[]
  preferred: ProfileId
  submit: (profile: ProfileId) => void
} & Close) {
  const t = useT()
  const [profile, setProfile] = useState(candidates.includes(preferred) ? preferred : candidates[0])
  return (
    <Modal title={t('Тип таблицы DAT', 'DAT table type')} onClose={close}>
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          submit(profile)
        }}
      >
        <strong>{name}</strong>
        <p className="muted">
          {t(
            'Имя файла не определяет тип записей. Выберите, к какой таблице относится этот файл.',
            'The filename does not identify the record type. Choose which table this file belongs to.',
          )}
        </p>
        <Dropdown
          label={t('Тип таблицы', 'Table type')}
          value={profile}
          options={candidates.map((id) => [id, id + ' · ' + profileLabel(id, t)])}
          onChange={(v) => setProfile(v as ProfileId)}
        />
        <div className="actions">
          <button type="button" className="outline" onClick={close}>
            {t('Отмена', 'Cancel')}
          </button>
          <button type="submit" className="primary">
            {t('Открыть', 'Open')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function NewFile({
  close,
  empty,
  initialName,
  initialProfile,
}: { initialName: string; initialProfile: ProfileId; empty: (d: EditableDocument) => void } & Close) {
  const t = useT(),
    [name, setName] = useState(initialName)
  const normalized = filename(name.trim(), 'dat')
  const profile = profileForFilename(normalized) ?? initialProfile
  const valid = !unsupportedOriginalName(normalized) && !!name.trim() && !/[<>:"/\\|?*]/.test(name)
  return (
    <Modal title={t('Новый документ', 'New document')} onClose={close}>
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) empty(createDocument(normalized, profile))
        }}
      >
        <label className="field">
          {t('Имя файла', 'Filename')}
          <input type="text" autoFocus required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>{t('Формат файла', 'File format')}</span>
          <div className="newProfile">
            <strong>
              {profile === 'systemmsg'
                ? layoutLabel('Interlude')
                : profileLabel(profile, t) + ' · High Five'}
            </strong>
            <span>
              {isStructuredProfile(profile)
                ? (getStructuredProfile(profile).defaultContainer ?? 'GamekitData413')
                : 'GamekitData413'}
            </span>
          </div>
        </div>
        <div className="actions">
          <button type="button" className="outline" onClick={close}>
            {t('Отмена', 'Cancel')}
          </button>
          <button type="submit" className="primary" disabled={!valid}>
            {t('Создать', 'Create')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function ExportDialog({
  source,
  baseline,
  close,
  done,
}: { source: ExportSource; baseline: Map<number, Row>; done: () => void } & Close) {
  const { doc, rows } = source
  const t = useT(),
    [format, setFormat] = useState<Format>(doc.format === 'txt' ? 'dat' : doc.format)
  const originalStem = doc.name.replace(/\.[^.]+$/, '')
  const originalExtension = /\.(dat|txt|json)$/i.exec(doc.name)?.[1]
  const extension = originalExtension?.toLowerCase() === format ? originalExtension : format
  const [name, setName] = useState(originalStem)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<EncodeProgress>()
  const inFlight = useRef(false)
  const warnings =
    source.kind === 'systemmsg'
      ? source.rows.filter((r) => missingTokens(baseline.get(r.id), r).length)
      : []
  const options: [Format, string][] = [
    [
      'dat',
      doc.container
        ? 'DAT · ' + doc.container
        : source.kind !== 'systemmsg'
          ? t('DAT · открытая таблица', 'DAT · plain table')
          : t('DAT · открытый SystemMsg', 'DAT · plain SystemMsg'),
    ],
    ['json', t('JSON · проект DATelier', 'JSON · DATelier project')],
  ]
  if (source.kind === 'structured') options.splice(1, 0, ['txt', 'TXT · DATelier (TSV)'])
  else if (source.kind === 'text') options.splice(1, 0, ['txt', 'TXT · TSV'])
  else if (!isFlame(source.doc.layout)) options.splice(1, 0, ['txt', 'TXT · FileEdit (TSV)'])
  async function save() {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setProgress(undefined)
    setError('')
    try {
      if (!name.trim() || /[<>:"/\\|?*]/.test(name))
        throw Error(t('Укажите корректное имя файла.', 'Enter a valid filename.'))
      const trimmed = name.trim()
      // The untouched default is the source basename, including any dots or
      // suffix already present in it. Strip a typed extension only on rename.
      const stem = trimmed === originalStem ? trimmed : trimmed.replace(/\.(dat|txt|tsv|json)$/i, '')
      const file = stem + '.' + extension
      const namedProfile = profileForFilename(file)
      if (
        format !== 'json' &&
        (unsupportedOriginalName(file) || (namedProfile && namedProfile !== documentProfile(doc)))
      )
        throw Error(
          t(
            'Имя файла соответствует другому типу таблицы.',
            'The filename belongs to a different table type.',
          ),
        )
      const bytes = await makeDocument(source, format, t, setProgress)
      download(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }), file)
      done()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      inFlight.current = false
      setSaving(false)
      setProgress(undefined)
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
            <span>.{extension}</span>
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
            ? doc.container
              ? t(
                  `Контейнер ${doc.container}. Записи будут упакованы и зашифрованы при скачивании.`,
                  `${doc.container} container. Records are packed and encoded when downloaded.`,
                )
              : t('Открытая двоичная таблица без шифрования.', 'Unencrypted plain binary table.')
            : format === 'txt'
              ? source.kind === 'structured'
                ? t(
                    'Типизированная TSV-таблица DATelier: все поля, массивы, кодировки и сведения о контейнере.',
                    'DATelier typed TSV: all fields, arrays, string encodings and container metadata.',
                  )
                : source.kind === 'text'
                  ? t(
                      'Два столбца: ID и строка ASCF. Сохраняются кодировка, терминатор и специальные символы.',
                      'Two columns: ID and ASCF string. Preserves encoding, terminator and special characters.',
                    )
                  : t(
                      '17 столбцов, разделитель — табуляция. Сохраняются служебные поля и кодировки строк.',
                      '17 tab-separated columns, preserving service fields and string modes.',
                    )
              : t(
                  'Документ со всеми полями для повторного открытия в DATelier.',
                  'All fields are preserved for reopening in DATelier.',
                )}
        </p>
        {saving && format === 'dat' && doc.container && (
          <div className="exportProgress">
            <span>
              {progress?.stage === 'encrypt'
                ? t('Шифрование DAT', 'Encrypting DAT')
                : progress?.stage === 'checksum'
                  ? t('Контрольная сумма', 'Calculating checksum')
                  : t('Упаковка записей', 'Packing records')}
              {progress?.stage === 'encrypt' && (
                <b>{Math.floor((progress.completed / progress.total) * 100)}%</b>
              )}
            </span>
            <progress
              aria-label={t('Ход экспорта DAT', 'DAT export progress')}
              max={progress?.stage === 'encrypt' ? progress.total : 1}
              value={progress?.stage === 'encrypt' ? progress.completed : undefined}
            />
          </div>
        )}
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

type RowDialogProps<R> = { existing: R[]; documentName: string; from?: R; submit: (r: R) => void } & Close
export function RowDialog({ existing, documentName, from, submit, close }: RowDialogProps<Row>) {
  const t = useT()
  return (
    <IdDialog
      existing={existing}
      close={close}
      title={
        from ? t('Дублировать сообщение', 'Duplicate message') : t('Добавить сообщение', 'Add message')
      }
      submit={(id) =>
        submit(
          from
            ? { ...from, id }
            : { ...blank(id), messageMode: defaultMessageMode(existing, documentName) },
        )
      }
    />
  )
}
export function TextRowDialog({ existing, documentName, from, submit, close }: RowDialogProps<TextRow>) {
  const t = useT()
  const nonempty = existing.filter((r) => r.text)
  const mode = nonempty.length
    ? nonempty.filter((r) => r.mode === 'a').length > nonempty.length / 2
      ? 'a'
      : 'u'
    : /-e(?:[.\-]|$)/i.test(documentName)
      ? 'a'
      : 'u'
  return (
    <IdDialog
      existing={existing}
      close={close}
      title={from ? t('Дублировать запись', 'Duplicate record') : t('Добавить запись', 'Add record')}
      submit={(id) => submit(from ? { ...from, id } : blankTextRow(id, mode))}
    />
  )
}
export function StructuredRowDialog({
  profile,
  existing,
  from,
  submit,
  close,
}: {
  profile: StructuredProfileId
  existing: StructuredRow[]
  from?: StructuredRow
  submit: (r: StructuredRow) => void
} & Close) {
  const t = useT()
  const descriptor = getStructuredProfile(profile)
  const keys = descriptor.keyFields.filter((key) => !descriptor.fields.find((f) => f.key === key)?.virtual)
  const extra = (descriptor.createFields ?? []).filter((key) => !keys.includes(key))
  const fieldFor = (key: string) => descriptor.fields.find((f) => f.key === key)!
  const fields = [...keys, ...extra].map(fieldFor)
  const numericKeys = keys.every((key) => ['uint', 'int', 'byte'].includes(fieldFor(key).kind))
  const virtual = descriptor.fields.some((f) => f.virtual)
  const used = useMemo(() => new Set(existing.map((r) => r.id)), [existing])
  const [values, setValues] = useState<string[]>(() => {
    let identity: string[]
    if (from && virtual) {
      identity = keys.map((key) => structuredText(from.values[key]))
    } else if (numericKeys) {
      // For a compound numeric key propose the next level of an existing
      // ID when duplicating; other additions suggest a fresh ID.
      if (from && keys.length === 2) {
        const first = Number(from.values[keys[0]])
        let level = Number(from.values[keys[1]]) + 1
        while (u32(level) && used.has(first + ':' + level)) level++
        if (u32(level)) identity = [String(first), String(level)]
        else identity = []
      } else identity = []
      if (!identity.length) {
        const ids = new Set(existing.map((r) => Number(r.values[keys[0]])))
        let next = existing.reduce((n, r) => Math.max(n, Number(r.values[keys[0]]) + 1), 1)
        if (!u32(next)) {
          next = 0
          while (ids.has(next)) next++
        }
        identity = keys.map((_, i) => String(i ? 1 : next))
      }
    } else {
      // A new/duplicated text-keyed record needs an explicit new alias.
      identity = keys.map((key) => (['uint', 'int', 'byte'].includes(fieldFor(key).kind) ? '0' : ''))
    }
    return [
      ...identity,
      ...extra.map((key) => structuredText(from?.values[key] ?? fieldFor(key).defaultValue ?? 0)),
    ]
  })
  const numberField = (kind: string) => kind === 'uint' || kind === 'int' || kind === 'byte'
  let error = ''
  const parsed: (string | number)[] = values.map((v, i) => {
    const kind = fields[i].kind
    if (numberField(kind)) {
      const n = Number(v)
      const valid =
        kind === 'int'
          ? /^-?\d+$/.test(v) && Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
          : /^\d+$/.test(v) && u32(n) && (kind !== 'byte' || n <= 255)
      if (!valid && !error) error = t('Введите допустимое целое значение.', 'Enter a valid integer.')
      return n
    }
    if (i < keys.length && !v.trim() && !error)
      error = t('Укажите уникальное имя записи.', 'Enter a unique record name.')
    return v
  })
  let candidate: StructuredRow | undefined
  if (!error) {
    try {
      candidate = createStructuredRow(profile, parsed.slice(0, keys.length), from, existing)
      extra.forEach((key, i) => {
        const value = parsed[keys.length + i]
        const kind = fieldFor(key).kind
        if (numberField(kind) && typeof value === 'number') candidate!.values[key] = value
        else if (kind === 'unicode' && typeof value === 'string') candidate!.values[key] = value
        else throw Error(t('Неверное дополнительное поле.', 'Invalid additional field.'))
      })
      validateStructuredRow(candidate, profile, t)
      if (used.has(candidate.id)) error = t('Такая запись уже существует.', 'This record already exists.')
    } catch {
      error = t('Некорректный ключ или значение записи.', 'Invalid record key or value.')
    }
  }
  return (
    <Modal
      title={from ? t('Дублировать запись', 'Duplicate record') : t('Добавить запись', 'Add record')}
      onClose={close}
    >
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error && candidate) submit(candidate)
        }}
      >
        {fields.map((field, i) => (
          <label className="field" key={field.key}>
            {t(...field.label)}
            <input
              type="text"
              inputMode={numberField(field.kind) ? 'numeric' : undefined}
              autoFocus={i === 0}
              spellCheck={false}
              value={values[i]}
              onChange={(e) => {
                const value = e.target.value
                setValues((old) => old.map((v, j) => (j === i ? value : v)))
              }}
            />
          </label>
        ))}
        {!numericKeys && (
          <p className="muted">
            {profile === 'commandname'
              ? t(
                  'Имя команды должно быть уникальным. Числовые ID и номер могут повторяться.',
                  'A command alias must be unique. Numeric ID and number may repeat.',
                )
              : t('Укажите уникальный ключ записи.', 'Choose a unique record key.')}
          </p>
        )}
        {virtual && (
          <p className="muted">
            {t(
              'Порядковый номер вхождения определяется автоматически по порядку строк в DAT.',
              'The occurrence number is derived automatically from DAT row order.',
            )}
          </p>
        )}
        <AlertLine msg={error} />
        <div className="actions">
          <button type="button" className="outline" onClick={close}>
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
function IdDialog({
  close,
  existing,
  title,
  submit,
}: { existing: { id: number }[]; title: string; submit: (id: number) => void } & Close) {
  const t = useT()
  const [id, change] = useState(() => String(existing.reduce((a, r) => Math.max(a, r.id + 1), 1)))
  const error =
    !/^\d+$/.test(id) || !u32(+id)
      ? t('Введите целый ID от 0 до 4294967295.', 'Enter an integer from 0 to 4294967295.')
      : existing.some((r) => r.id === +id)
        ? t('Такой ID уже существует.', 'This ID already exists.')
        : ''
  return (
    <Modal title={title} onClose={close}>
      <form
        className="dialogBody stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error) submit(+id)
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
        <h3>DATelier · Scryde High Five</h3>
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
            `Поддерживаемые DAT: ${originalNames.length}. GamekitData413 и Lineage2Ver413 открываются и сохраняются в исходном формате. Также доступны открытые DAT, таблицы TXT/TSV и JSON. Исходные файлы в библиотеке не изменяются.`,
            `Supported DAT files: ${originalNames.length}. GamekitData413 and Lineage2Ver413 open and save in their original format. Plain DAT, TXT/TSV and JSON are also supported. Library originals stay unchanged.`,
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
