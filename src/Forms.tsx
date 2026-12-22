import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FilePlus2, FileText, Files, LoaderCircle, Search, TriangleAlert, X } from 'lucide-react'
import { blank, defaultMessageMode, missingTokens, u32, type Row, type Format } from './model.ts'
import { AlertLine, Dropdown, Modal, useT } from './ui.tsx'
import type { EncodeProgress } from './gamekit413.ts'
import { filename } from './files.ts'
import {
  createScrydeDocument,
  SCRYDE_DAT_CONTAINER,
  documentProfile,
  makeScrydeDocument,
  readDocument,
  type EditableDocument,
  type ExportSource,
} from './documents.ts'
import { originalNames, profileForFilename, profileLabel, type ProfileId } from './profiles.ts'
import { blankTextRow, type TextRow } from './textTable.ts'
import { getStructuredProfile, type StructuredProfileId } from './structuredProfiles.ts'
import {
  createStructuredRow,
  structuredText,
  validateStructuredRow,
  type StructuredRow,
} from './structuredTable.ts'
import { category, download, language, originalFile, originalFiles, type OriginalFile } from './catalog.ts'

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
            'В файле может использоваться несколько совместимых схем. Выберите тип таблицы, чтобы открыть его без потери данных.',
            'Multiple compatible layouts are possible. Choose the table type to import without losing data.',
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
  complete,
  initialName,
}: { initialName: string; complete: (d: EditableDocument) => void } & Close) {
  const t = useT()
  const initial =
    originalFiles.find((item) => item.name.toLowerCase() === initialName.toLowerCase()) ?? originalFiles[0]
  const [selected, setSelected] = useState(initial.name)
  const [name, setName] = useState(initial.name)
  const [query, setQuery] = useState('')
  const [locale, setLocale] = useState('')
  const [source, setSource] = useState<'original' | 'empty'>('original')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  function filter(q: string, lang: string) {
    const search = q.trim().toLowerCase()
    return originalFiles.filter(
      (item) =>
        (!lang || language(item.name) === lang) &&
        [item.name, category(item.name, t)].join(' ').toLowerCase().includes(search),
    )
  }
  const filtered = filter(query, locale)
  const item = filtered.find((entry) => entry.name === selected)
  const normalized = filename(name.trim(), 'dat')
  const namedProfile = profileForFilename(normalized)
  const profileConflict = !!item && !!namedProfile && namedProfile !== item.profile
  const valid = !!item && !!name.trim() && !/[<>:"/\\|?*\u0000-\u001f]/.test(name) && !profileConflict

  function choose(entry: OriginalFile) {
    setSelected(entry.name)
    setName(entry.name)
    setError('')
  }
  function updateFilters(q: string, lang: string) {
    setQuery(q)
    setLocale(lang)
    const next = filter(q, lang)
    if (next.length && !next.some((entry) => entry.name === selected)) choose(next[0])
    setError('')
  }
  function cancel() {
    pending.current?.abort()
    close()
  }
  async function submit() {
    if (!valid || !item || pending.current) return
    if (source === 'empty') {
      complete(createScrydeDocument(normalized, item.profile))
      return
    }
    const operation = new AbortController()
    pending.current = operation
    setBusy(true)
    setError('')
    try {
      const file = await originalFile(item.name, t, operation.signal)
      if (operation.signal.aborted) return
      const doc = await readDocument(file, t, item.profile)
      if (!operation.signal.aborted) complete({ ...doc, name: normalized })
    } catch (e) {
      if (!operation.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : t('Не удалось открыть оригинал.', 'Could not open the original.'),
        )
    } finally {
      if (!operation.signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return (
    <Modal title={t('Создать документ', 'Create document')} onClose={cancel} variant="createLibrary">
      <form
        className="dialogBody createBody"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <p className="createIntro muted">
          {t(
            'Выберите таблицу High Five и начните с исходных данных или пустого документа.',
            'Choose a High Five table and start with original data or an empty document.',
          )}
        </p>
        <div
          className="createSources"
          role="radiogroup"
          aria-label={t('Источник документа', 'Document source')}
        >
          <label className="createSourceOption">
            <input
              type="radio"
              name="create-source"
              aria-label={t('Из оригинала', 'From original')}
              disabled={busy}
              checked={source === 'original'}
              onChange={() => {
                setSource('original')
                setError('')
              }}
            />
            <FileText />
            <span>
              <strong>{t('Из оригинала', 'From original')}</strong>
              <small>{t('Готовая копия для правок', 'Ready-to-edit copy')}</small>
            </span>
          </label>
          <label className="createSourceOption">
            <input
              type="radio"
              name="create-source"
              aria-label={t('Пустая таблица', 'Empty table')}
              disabled={busy}
              checked={source === 'empty'}
              onChange={() => {
                setSource('empty')
                setError('')
              }}
            />
            <FilePlus2 />
            <span>
              <strong>{t('Пустая таблица', 'Empty table')}</strong>
              <small>{t('Заполните с нуля', 'Start from scratch')}</small>
            </span>
          </label>
        </div>
        <div className="createToolbar">
          <div className="query">
            <Search />
            <input
              autoFocus
              autoComplete="off"
              type="text"
              id="catalog-search"
              aria-label={t('Поиск по имени или категории', 'Search name or category')}
              placeholder={t('Поиск по имени или категории', 'Search name or category')}
              value={query}
              disabled={busy}
              onChange={(e) => updateFilters(e.target.value, locale)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (filtered[0]) choose(item ?? filtered[0])
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="icon"
                aria-label={t('Сбросить поиск', 'Clear search')}
                disabled={busy}
                onClick={() => updateFilters('', locale)}
              >
                <X />
              </button>
            )}
          </div>
          <div className="segments" aria-label={t('Язык таблицы', 'Table language')}>
            {['', 'EN', 'RU', '—'].map((lang) => (
              <button
                type="button"
                key={lang}
                aria-pressed={lang === locale}
                disabled={busy}
                onClick={() => updateFilters(query, lang)}
              >
                {lang || t('Все', 'All')}
              </button>
            ))}
          </div>
        </div>
        <div className="createCatalog">
          <div className="catalogGrid catalogHead">
            <span>
              {t('Файл', 'File')} · {filtered.length}
            </span>
            <span>{t('Категория', 'Category')}</span>
            <span>{t('Язык', 'Lang')}</span>
          </div>
          <div
            className="fileScroller"
            role="group"
            aria-label={t('Доступные таблицы', 'Available tables')}
          >
            {filtered.map((entry) => (
              <button
                type="button"
                key={entry.name}
                className="catalogGrid"
                aria-pressed={entry.name === selected}
                disabled={busy}
                onClick={() => choose(entry)}
              >
                <span>
                  <FileText />
                  {entry.name}
                </span>
                <span>{category(entry.name, t)}</span>
                <span>{language(entry.name)}</span>
              </button>
            ))}
            {!filtered.length && (
              <div className="empty">
                <Files />
                {t('Совпадений нет', 'No results')}
              </div>
            )}
          </div>
        </div>
        <div className="createFileDetails">
          <label className="field">
            {t('Имя файла', 'Filename')}
            <input
              type="text"
              required
              maxLength={170}
              value={name}
              disabled={busy || !item}
              aria-invalid={profileConflict || undefined}
              onChange={(e) => {
                setName(e.target.value)
                setError('')
              }}
            />
          </label>
          <code>{SCRYDE_DAT_CONTAINER}</code>
        </div>
        <AlertLine
          msg={
            profileConflict
              ? t(
                  'Имя файла соответствует другому типу таблицы.',
                  'The filename belongs to a different table type.',
                )
              : error
          }
        />
        <div className="actions createActions">
          <span className="muted" aria-live="polite">
            {busy ? t('Чтение оригинала…', 'Reading original…') : item ? profileLabel(item.profile, t) : ''}
          </span>
          <button type="button" className="outline" onClick={cancel}>
            {t('Отмена', 'Cancel')}
          </button>
          <button type="submit" className="primary" disabled={!valid || busy}>
            {busy ? <LoaderCircle className="spinning" /> : <FilePlus2 />}
            {busy ? t('Загрузка…', 'Loading…') : t('Создать', 'Create')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

type ContainerChoice = 'plain' | typeof SCRYDE_DAT_CONTAINER

export function ExportDialog({
  source,
  baseline,
  close,
  done,
}: { source: ExportSource; baseline: Map<number, Row>; done: () => void } & Close) {
  const { doc, rows } = source
  const t = useT(),
    [format, setFormat] = useState<Format>('dat')
  const lastDot = doc.name.lastIndexOf('.')
  const hasExtension = lastDot > 0 && lastDot < doc.name.length - 1
  const originalStem = hasExtension ? doc.name.slice(0, lastDot) : doc.name
  const originalExtension = hasExtension ? doc.name.slice(lastDot + 1) : ''
  const [name, setName] = useState(originalStem)
  const [nameEdited, setNameEdited] = useState(false)
  const preservesName = format === 'dat' && doc.format === 'dat' && !nameEdited
  const extension = preservesName
    ? originalExtension
    : originalExtension.toLowerCase() === format
      ? originalExtension
      : format
  const [containerChoice, setContainerChoice] = useState<ContainerChoice>(SCRYDE_DAT_CONTAINER)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<EncodeProgress>()
  const inFlight = useRef(false)
  const targetContainer = containerChoice === 'plain' ? undefined : SCRYDE_DAT_CONTAINER
  // The untouched default is the source basename, including any dots or
  // suffix already present in it. Strip a typed extension only on rename.
  const trimmed = name.trim()
  const stem = trimmed === originalStem ? trimmed : trimmed.replace(/\.(dat|txt|tsv|json)$/i, '')
  const outputName = preservesName ? doc.name : stem + '.' + extension
  const containerOptions: [ContainerChoice, string][] = [
    [SCRYDE_DAT_CONTAINER, SCRYDE_DAT_CONTAINER],
    ['plain', t('Открытая таблица · без шифрования', 'Plain table · unencrypted')],
  ]
  const warnings =
    source.kind === 'systemmsg'
      ? source.rows.filter((r) => missingTokens(baseline.get(r.id), r).length)
      : []
  const options: [Format, string][] = [
    [
      'dat',
      targetContainer
        ? 'DAT · ' + targetContainer
        : source.kind !== 'systemmsg'
          ? t('DAT · открытая таблица', 'DAT · plain table')
          : t('DAT · открытый SystemMsg', 'DAT · plain SystemMsg'),
    ],
    ['json', t('JSON · проект DATelier', 'JSON · DATelier project')],
  ]
  if (source.kind === 'structured') options.splice(1, 0, ['txt', 'TXT · DATelier (TSV)'])
  else if (source.kind === 'text') options.splice(1, 0, ['txt', 'TXT · TSV'])
  else options.splice(1, 0, ['txt', doc.container ? 'TXT · DATelier (TSV)' : 'TXT · FileEdit (TSV)'])
  async function save() {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setProgress(undefined)
    setError('')
    try {
      if (
        !outputName.trim() ||
        (!preservesName && !stem.trim()) ||
        /[<>:"/\\|?*\u0000-\u001f]/.test(outputName)
      )
        throw Error(t('Укажите корректное имя файла.', 'Enter a valid filename.'))
      const file = outputName
      const namedProfile = profileForFilename(file)
      if (!preservesName && format !== 'json' && namedProfile && namedProfile !== documentProfile(doc))
        throw Error(
          t(
            'Имя файла соответствует другому типу таблицы.',
            'The filename belongs to a different table type.',
          ),
        )
      const bytes = await makeScrydeDocument(
        source,
        format,
        t,
        setProgress,
        format === 'dat' ? { plain: containerChoice === 'plain', filename: file } : undefined,
      )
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
              onChange={(e) => {
                setName(e.target.value)
                setNameEdited(e.target.value !== originalStem)
                setError('')
              }}
            />
            {extension && <span>.{extension}</span>}
          </div>
        </label>
        <Dropdown
          value={format}
          onChange={(s) => {
            setFormat(s as Format)
            setError('')
          }}
          label={t('Формат', 'Format')}
          options={options}
          disabled={saving}
        />
        {format === 'dat' && (
          <Dropdown
            label={t('Контейнер', 'Container')}
            value={containerChoice}
            options={containerOptions}
            onChange={(v) => {
              setContainerChoice(v as ContainerChoice)
              setError('')
            }}
            disabled={saving}
          />
        )}
        <p className="muted">
          {format === 'dat'
            ? targetContainer
              ? t(
                  `Зашифрованный DAT для Scryde High Five · ${targetContainer}. Исходный файл не изменяется.`,
                  `Encrypted DAT for Scryde High Five · ${targetContainer}. The source file stays unchanged.`,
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
                      'Два столбца: ID и строка ASCF. Сохраняются кодировка, терминатор, специальные символы и сведения о контейнере.',
                      'Two columns: ID and ASCF string. Preserves encoding, terminator, special characters and container metadata.',
                    )
                  : doc.container
                    ? t(
                        '17 столбцов DATelier со служебными полями, кодировками строк и метаданными контейнера.',
                        '17 DATelier columns preserving service fields, string modes and container metadata.',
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
        {saving && format === 'dat' && targetContainer && (
          <div className="exportProgress">
            <span>
              {progress?.stage === 'encrypt'
                ? t('Шифрование DAT', 'Encrypting DAT')
                : progress?.stage === 'checksum'
                  ? t('Контрольная сумма', 'Calculating checksum')
                  : t('Упаковка записей', 'Packing records')}
              {progress?.stage === 'encrypt' && progress.total > 0 && (
                <b>{Math.floor((progress.completed / progress.total) * 100)}%</b>
              )}
            </span>
            <progress
              aria-label={t('Ход экспорта DAT', 'DAT export progress')}
              max={progress?.stage === 'encrypt' && progress.total > 0 ? progress.total : 1}
              value={progress?.stage === 'encrypt' && progress.total > 0 ? progress.completed : undefined}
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
            'Текущий профиль — Scryde High Five / GamekitData413. Это независимый проект. Все операции происходят локально в браузере.',
            'The active profile is Scryde High Five / GamekitData413. This independent editor runs locally in your browser.',
          )}
        </p>
        <h4>{t('Как начать', 'Getting started')}</h4>
        <p>
          {t(
            'Нажмите «Открыть файл» или перетащите таблицу на страницу. Кнопка «Создать» позволяет открыть копию оригинала или пустую таблицу. Переключайтесь между документами в верхнем списке: у каждого своя история правок. В предпросмотре можно задать значения $s1 и $c1, не меняя текст записи.',
            'Open a file or drop a table onto this page. Choose Create to open a copy of an original or an empty table. Switch between documents at the top; each has its own edit history. Preview values for $s1 and $c1 without editing the original tokens.',
          )}
        </p>
        <p>
          {t(
            `Поддерживается ${originalNames.length} имён DAT. Открывайте собственные файлы GamekitData413: при скачивании DAT шифруется автоматически. Открытые DAT без шифрования, таблицы TXT/TSV и проекты JSON тоже можно импортировать и экспортировать. Оригиналы доступны по кнопке «Создать» и не меняются при редактировании.`,
            `Supported DAT filenames: ${originalNames.length}. Open your own GamekitData413 files: DAT downloads are encrypted automatically. Unencrypted DAT, TXT/TSV tables and JSON projects can also be imported and exported. Originals are available via Create and remain unchanged when edited.`,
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
