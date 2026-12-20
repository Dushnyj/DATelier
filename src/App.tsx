import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  ChevronDown,
  CircleHelp,
  Columns2,
  Download,
  FolderOpen,
  PanelTop,
  FileUp,
  ListPlus,
  Check,
  X,
  Plus,
  ChevronRight,
} from 'lucide-react'
import { Dictionary } from './Dictionary.tsx'
import { Inspector } from './Inspector.tsx'
import { Compare } from './Compare.tsx'
import { Library, type OriginalStatus } from './Library.tsx'
import { FilePicker } from './FilePicker.tsx'
import { ExportDialog, Help, RowDialog, NewFile } from './Forms.tsx'
import { HintButton, Locale, Modal, Undo } from './ui.tsx'
import { initial, type Action } from './history.ts'
import { DEFAULT, workspaceReducer, session, unsaved, type DonorOrigin } from './Workspace.ts'
import { readLocal, type DocumentFile } from './files.ts'
import { originals, originalFile, download, prettySize } from './catalog.ts'
import {
  changedIds,
  indexRows,
  same,
  validate,
  MAX_ROWS,
  MAX_BYTES,
  countLabel,
  layoutLabel,
  type Language,
  type Row,
  type Translate,
} from './model.ts'
import cat from '/cat.svg'
import ruFlag from './flags/ru.svg'
import gbFlag from './flags/gb.svg'

const flags = { ru: ruFlag, en: gbFlag }

type Dialog = 'new' | 'export' | 'help' | 'add' | 'duplicate' | 'delete' | 'error' | 'discard'
function language(): Language {
  try {
    return localStorage.getItem('datelier-lang') === 'en' ? 'en' : 'ru'
  } catch {
    return 'ru'
  }
}
const empty = initial([])
export default function App() {
  const [lang, setLang] = useState<Language>(language)
  const t = useMemo<Translate>(() => (ru, en) => (lang === 'ru' ? ru : en), [lang])
  const [workspace, send] = useReducer(workspaceReducer, { active: DEFAULT, sessions: [] })
  const { active, sessions } = workspace
  const sessionNow = sessions.find((i) => i.key === active)
  const doc = sessionNow?.file
  const { rows, id, past, future } = sessionNow?.history ?? empty
  const original = originals.find((o) => o.name === active)
  const [status, setStatus] = useState<OriginalStatus>()
  const [compare, setCompare] = useState(false),
    [mobile, setMobile] = useState(false),
    [reveal, setReveal] = useState(0)
  const [dialog, setDialog] = useState<Dialog>(),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [pending, setPending] = useState('')
  const [localeMenu, showLocale] = useState(false)
  const languageBox = useRef<HTMLDivElement>(null)
  const [drag, dragging] = useState(false),
    [busy, loading] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    fileMode = useRef(false),
    reading = useRef(false),
    nextId = useRef(1),
    viewEpoch = useRef(0)
  const [clips, setClips] = useState(new Map<string, File>())
  const baseline = useMemo(() => indexRows(doc?.rows ?? []), [doc])
  const current = useMemo(() => indexRows(rows), [rows])
  const row = id === null ? undefined : current.get(id)
  const modified = useMemo(() => changedIds(rows, baseline), [rows, baseline])
  const dirty = !!sessionNow && unsaved(sessionNow.history)
  const anyDirty = sessions.some((s) => unsaved(s.history))
  const soundOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.itemSound).filter(Boolean))).sort(),
    [rows],
  )
  const parameterChoices = useMemo(() => {
    const all = [...(doc?.rows ?? []), ...rows]
    return {
      groups: [...new Set(all.map((row) => row.group))],
      types: [...new Set(all.map((row) => row.type))],
    }
  }, [doc, rows])
  const sourceFile = status?.name === original?.name ? status?.file : undefined
  const compareSources = [
    ...(__HAS_ORIGINALS__ && doc?.layout === 'Interlude'
      ? originals.map((item) => ({
          key: 'catalog:' + item.name,
          label: t('Оригинал', 'Original') + ' · ' + item.name,
        }))
      : []),
    ...sessions.flatMap((item, index) =>
      item.key !== active && item.file.layout === doc?.layout
        ? [
            {
              key: 'session:' + item.key,
              label: t('Открыт', 'Open') + ' · ' + item.file.name + ' (#' + (index + 1) + ')',
            },
          ]
        : [],
    ),
  ]
  const compareSourceLabel =
    sessionNow?.donorOrigin === 'catalog'
      ? t('Оригинал из каталога', 'Catalog original')
      : sessionNow?.donorOrigin === 'session'
        ? t('Снимок открытого документа', 'Open document snapshot')
        : t('Локальный файл', 'Local file')
  const dispatch = (action: Action) => send({ kind: 'edit', key: active, action })
  const docName = doc?.name ?? original?.name ?? ''
  useEffect(() => {
    if (!original) return
    let current = true
    if (!__HAS_ORIGINALS__) {
      setStatus({
        name: original.name,
        error: t('В этой сборке доступен только индекс.', 'Only the index is available in this build.'),
      })
      return
    }
    originalFile(original, t)
      .then((file) => {
        if (current) setStatus({ name: original.name, file })
      })
      .catch((e) => {
        if (current) setStatus({ name: original.name, error: e.message })
      })
    return () => {
      current = false
    }
  }, [original, t])
  function close() {
    setDialog(undefined)
    setError('')
    setPending('')
  }
  function problem(msg: string) {
    setError(msg)
    setDialog('error')
  }
  function showRow() {
    setReveal((n) => n + 1)
    setMobile(true)
  }
  function select(n: number) {
    dispatch({ type: 'select', id: n })
    setMobile(true)
  }
  function exitMode() {
    viewEpoch.current++
    setCompare(false)
    setMobile(false)
    setToast('')
    close()
  }
  function change(key: string) {
    exitMode()
    send({ kind: 'switch', key })
  }
  function closeTab(key: string) {
    const item = sessions.find((s) => s.key === key)
    if (!item) return
    if (unsaved(item.history)) {
      setPending(key)
      setDialog('discard')
      return
    }
    if (key === active) exitMode()
    send({ kind: 'close', key })
  }
  function load(next: DocumentFile) {
    exitMode()
    send({ kind: 'add', data: session('file-' + nextId.current++, next) })
  }
  function add(r: Row) {
    if (rows.length >= MAX_ROWS) return problem(t('Достигнут лимит записей.', 'Record limit reached.'))
    dispatch({ type: 'edit', rows: [...rows, r], id: r.id })
    showRow()
    close()
  }
  function update(patch: Partial<Row>, separateEdit = false) {
    if (!row) return
    const next = { ...row, ...patch }
    if (same(row, next)) return
    dispatch({
      type: 'edit',
      rows: rows.map((r) => (r.id === row.id ? next : r)),
      id: row.id,
      group: separateEdit ? '' : row.id + ':' + Object.keys(patch)[0],
      time: Date.now(),
    })
  }
  function remove() {
    const index = rows.findIndex((r) => r.id === id)
    const rest = rows.filter((r) => r.id !== id)
    dispatch({ type: 'edit', rows: rest, id: rest[Math.min(index, rest.length - 1)]?.id ?? null })
    close()
    setMobile(false)
    setReveal((n) => n + 1)
  }
  function transfer(next: Row[], id: number, n: number) {
    if (!doc) return false
    try {
      validate(next, doc.layout, t)
    } catch (e) {
      problem((e as Error).message)
      return false
    }
    dispatch({ type: 'edit', rows: next, id })
    setToast(t('Перенесено: ', 'Transferred: ') + n)
    return true
  }
  function pick(asDonor = false) {
    fileMode.current = asDonor
    input.current?.click()
  }
  function assignDonor(next: DocumentFile, origin: DonorOrigin) {
    if (!doc) return
    if (doc.layout !== next.layout)
      throw Error(
        t('Структуры документов различаются: ', 'Different document layouts: ') +
          layoutLabel(doc.layout) +
          ' / ' +
          layoutLabel(next.layout),
      )
    send({ kind: 'compare', key: active, donor: next, origin })
    setCompare(true)
    close()
  }
  async function readDonor(loadSource: () => Promise<DocumentFile>, origin: DonorOrigin) {
    if (reading.current || !doc) return
    const epoch = viewEpoch.current
    reading.current = true
    loading(true)
    try {
      const next = await loadSource()
      // Do not open a stale source in a different working session after navigation.
      if (epoch === viewEpoch.current) assignDonor(next, origin)
    } catch (e) {
      if (epoch === viewEpoch.current) problem((e as Error).message)
    } finally {
      reading.current = false
      loading(false)
    }
  }
  function chooseCompareSource(key: string) {
    if (!doc || reading.current) return
    if (key.startsWith('catalog:')) {
      const item = originals.find((o) => 'catalog:' + o.name === key)
      if (item) void readDonor(async () => readLocal(await originalFile(item, t), t), 'catalog')
      return
    }
    const item = sessions.find((s) => 'session:' + s.key === key && s.key !== active)
    if (item) {
      try {
        // A source is an immutable comparison snapshot, not another session's live editor.
        assignDonor({ ...item.file, rows: item.history.rows.map((r) => ({ ...r })) }, 'session')
      } catch (e) {
        problem((e as Error).message)
      }
    }
  }
  async function read(file: File, asDonor: boolean) {
    if (asDonor && doc) return readDonor(() => readLocal(file, t), 'local')
    if (reading.current) return
    reading.current = true
    loading(true)
    try {
      if (file.size > MAX_BYTES) throw Error(t('Файл больше 32 МБ.', 'File exceeds 32 MB.'))
      const next = await readLocal(file, t)
      load(next)
    } catch (e) {
      problem((e as Error).message)
    } finally {
      reading.current = false
      loading(false)
    }
  }
  function setLocale(l: Language) {
    setLang(l)
    showLocale(false)
    try {
      localStorage.setItem('datelier-lang', l)
    } catch {
      /* session only */
    }
  }
  const history = {
    canUndo: !!past.length,
    canRedo: !!future.length,
    undo: () => {
      dispatch({ type: 'undo' })
      setReveal((v) => v + 1)
    },
    redo: () => {
      dispatch({ type: 'redo' })
      setReveal((v) => v + 1)
    },
  }
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = `${dirty ? '• ' : ''}${docName} — DATelier`
  }, [lang, docName, dirty])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (!anyDirty) return
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [anyDirty])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (e.key === 'Escape') showLocale(false)
      if (document.querySelector('dialog[open]') || !(e.ctrlKey || e.metaKey)) return
      if (e.code === 'KeyK') {
        e.preventDefault()
        setMobile(false)
        if (original && window.matchMedia('(max-width:820px)').matches) {
          if (!document.querySelector('.fileSearch')) document.getElementById('file-toggle')?.click()
          document.querySelector<HTMLInputElement>('.fileSearch input')?.focus()
        } else
          requestAnimationFrame(() =>
            document.getElementById(original ? 'catalog-search' : 'list-query')?.focus(),
          )
      }
      if (e.code === 'KeyP') {
        e.preventDefault()
        document.getElementById('file-toggle')?.click()
      }
      if (e.code === 'KeyS') {
        e.preventDefault()
        if (doc) setDialog('export')
      }
      if (e.code === 'KeyO') {
        e.preventDefault()
        pick()
      }
      if (!doc || el.matches('input:not([type=checkbox],[type=range],[type=color]),textarea')) return
      if (e.code === 'KeyZ') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
      }
      if (e.code === 'KeyY') {
        e.preventDefault()
        history.redo()
      }
    }
    function pointer(e: Event) {
      if (!languageBox.current?.contains(e.target as Node)) showLocale(false)
    }
    function over(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) dragging(true)
    }
    function leave(e: DragEvent) {
      if (!e.relatedTarget) dragging(false)
    }
    function drop(e: DragEvent) {
      e.preventDefault()
      dragging(false)
      if (document.querySelector('dialog[open]')) return
      const files = e.dataTransfer?.files
      if (!files?.length) return
      if (files.length > 1) return problem(t('Перетащите один файл за раз.', 'Drop one file at a time.'))
      void read(files[0], compare)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  })
  const fileLabel = t('Открыть файл', 'Open file'),
    exportLabel = t('Скачать', 'Download')
  return (
    <Locale.Provider value={t}>
      <header className="top">
        <div className="brand">
          <img src={cat} alt="" />
          <span>
            DAT<b>elier</b>
          </span>
        </div>
        <i className="divider" />
        <FilePicker workspace={workspace} change={change} closeTab={closeTab} />
        {doc && <Undo {...history} />}
        <div className="topActions">
          {doc && (
            <button
              className="plain compareBtn"
              aria-pressed={compare}
              onClick={() => {
                viewEpoch.current++
                setCompare(!compare)
                setMobile(false)
              }}
              aria-label={compare ? t('Редактор', 'Editor') : t('Сравнить', 'Compare')}
            >
              {compare ? <PanelTop /> : <Columns2 />}
              <span>{compare ? t('Редактор', 'Editor') : t('Сравнить', 'Compare')}</span>
            </button>
          )}
          <div className="combo">
            <button aria-label={fileLabel} className="plain openBtn" onClick={() => pick()} disabled={busy}>
              <FolderOpen />
              <span>{fileLabel}</span>
            </button>
            <HintButton label={t('Новый документ', 'New document')} onClick={() => setDialog('new')}>
              <Plus />
            </HintButton>
          </div>
          {doc ? (
            <button
              className="primary exportBtn"
              aria-label={exportLabel}
              onClick={() => setDialog('export')}
            >
              <Download />
              <span>{exportLabel}</span>
            </button>
          ) : (
            <button
              className="outline exportBtn"
              aria-label={t('Скачать оригинал', 'Download original')}
              disabled={!sourceFile}
              onClick={() => {
                if (sourceFile) download(sourceFile, sourceFile.name)
              }}
            >
              <Download />
              <span>{t('Оригинал', 'Original')}</span>
            </button>
          )}
          <i className="divider" />
          <HintButton label={t('Справка', 'Help')} onClick={() => setDialog('help')}>
            <CircleHelp />
          </HintButton>
          <div className="lang" ref={languageBox}>
            <button
              className="plain"
              aria-label={t('Язык', 'Language')}
              aria-expanded={localeMenu}
              onClick={() => showLocale(!localeMenu)}
            >
              <img src={flags[lang]} alt="" />
              {lang.toUpperCase()}
              <ChevronDown className="small" />
            </button>
            {localeMenu && (
              <div className="menu">
                {(['ru', 'en'] as const).map((l) => (
                  <button key={l} lang={l} aria-current={lang === l} onClick={() => setLocale(l)}>
                    <img src={flags[l]} alt="" />
                    {l === 'ru' ? 'Русский' : 'English'}
                    {l === lang && <Check />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>
      <input
        hidden
        ref={input}
        type="file"
        aria-label="SystemMsg"
        accept=".dat,.txt,.tsv,.json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void read(f, fileMode.current)
        }}
      />
      <main
        className={
          original
            ? 'workspace originalView'
            : compare
              ? 'workspace comparing'
              : mobile && row
                ? 'workspace detail'
                : 'workspace'
        }
      >
        {original ? (
          <Library
            item={original}
            status={status}
            select={change}
            pick={() => pick()}
            create={() => setDialog('new')}
            busy={busy}
            edit={() => {
              if (sourceFile) void read(sourceFile, false)
            }}
          />
        ) : (
          doc &&
          (compare ? (
            <Compare
              key={active}
              rows={rows}
              base={doc}
              donor={sessionNow?.donor}
              sourceChoices={compareSources}
              chooseSource={chooseCompareSource}
              busy={busy}
              sourceLabel={compareSourceLabel}
              open={() => pick(true)}
              apply={transfer}
            />
          ) : (
            <>
              <Dictionary
                key={active}
                id={id}
                rows={rows}
                reveal={reveal}
                modified={modified.ids}
                choose={select}
                add={() => setDialog('add')}
              />
              {row ? (
                <Inspector
                  key={'inspect-' + active}
                  row={row}
                  original={baseline.get(row.id)}
                  layout={doc.layout}
                  duplicate={() => setDialog('duplicate')}
                  remove={() => setDialog('delete')}
                  back={() => setMobile(false)}
                  update={update}
                  reset={() => {
                    const old = baseline.get(row.id)
                    if (old) update(old, true)
                  }}
                  options={soundOptions}
                  groups={parameterChoices.groups}
                  types={parameterChoices.types}
                  clips={clips}
                  addClips={(files) =>
                    setClips((prev) => {
                      const out = new Map(prev)
                      for (const f of files) out.set(f.name.replace(/\.[^.]+$/, ''), f)
                      return out
                    })
                  }
                />
              ) : (
                <div className="panel inspector empty">
                  <ListPlus />
                  <button className="outline" onClick={() => setDialog('add')}>
                    {t('Добавьте первое сообщение', 'Add your first message')}
                  </button>
                </div>
              )}
            </>
          ))
        )}
      </main>
      <footer className="status">
        <span role="status">
          {busy ? (
            t('Чтение файла…', 'Reading file…')
          ) : original ? (
            <>
              {original.name}
              <ChevronRight />
              {prettySize(original.bytes)}
            </>
          ) : (
            <>
              {countLabel(rows.length, t)}
              {modified.count > 0 && (
                <>
                  <i className="divider" />
                  {t('Изменено: ', 'Changed: ')}
                  {modified.count}
                </>
              )}
              {dirty && <i className="unsaved" />}
            </>
          )}
        </span>
        <span className="privacy">
          <i className="dot" />
          Scryde High Five
        </span>
      </footer>
      {drag && (
        <div className="drag">
          <FileUp />
          {compare ? t('Открыть для сравнения', 'Open for comparison') : fileLabel}
        </div>
      )}
      {toast && !dialog && (
        <div className="toast" role="status">
          {toast}
          <HintButton label={t('Закрыть', 'Close')} onClick={() => setToast('')}>
            <X />
          </HintButton>
        </div>
      )}
      {dialog === 'new' && (
        <NewFile
          close={close}
          empty={load}
          initialName={original?.name === 'systemmsg-ru.dat' ? original.name : DEFAULT}
        />
      )}
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'export' && doc && (
        <ExportDialog
          doc={doc}
          rows={rows}
          baseline={baseline}
          close={close}
          done={() => {
            dispatch({ type: 'save' })
            close()
            setToast(t('Файл отправлен на скачивание', 'Download started'))
          }}
        />
      )}
      {(dialog === 'add' || dialog === 'duplicate') && (
        <RowDialog
          existing={rows}
          documentName={docName}
          from={dialog === 'duplicate' ? row : undefined}
          close={close}
          submit={add}
        />
      )}
      {(dialog === 'delete' || dialog === 'discard') && (
        <Modal
          title={
            dialog === 'delete'
              ? t('Удалить сообщение', 'Delete message') + ' #' + id + '?'
              : t('Закрыть документ?', 'Close document?')
          }
          onClose={close}
        >
          <div className="dialogBody">
            <p>
              {dialog === 'delete'
                ? t('Строку можно вернуть кнопкой «Отменить».', 'You can restore this record with Undo.')
                : t(
                    'Изменения не скачаны. Если продолжить, они будут потеряны.',
                    'Your edits have not been exported. Continuing will discard them.',
                  )}
            </p>
            <div className="actions">
              <button className="outline" onClick={close}>
                {t('Отмена', 'Cancel')}
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (dialog === 'delete') remove()
                  else {
                    if (pending === active) exitMode()
                    send({ kind: 'close', key: pending })
                    close()
                  }
                }}
              >
                {dialog === 'delete'
                  ? t('Удалить', 'Delete')
                  : t('Закрыть без сохранения', 'Discard changes')}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === 'error' && (
        <Modal title={t('Не удалось выполнить действие', 'Unable to complete action')} onClose={close}>
          <div className="dialogBody">
            <p role="alert">{error}</p>
            <div className="actions">
              <button className="primary" onClick={close}>
                {t('Понятно', 'OK')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Locale.Provider>
  )
}
