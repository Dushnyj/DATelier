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
} from 'lucide-react'
import { StructuredEditor } from './StructuredEditor.tsx'
import { TextEditor } from './TextEditor.tsx'
import { Dictionary } from './Dictionary.tsx'
import { Inspector } from './Inspector.tsx'
import { Compare, TextCompare, StructuredCompare } from './Compare.tsx'
import { Library } from './Library.tsx'
import { FilePicker } from './FilePicker.tsx'
import {
  ExportDialog,
  Help,
  RowDialog,
  TextRowDialog,
  StructuredRowDialog,
  NewFile,
  ImportProfile,
} from './Forms.tsx'
import { HintButton, Locale, Modal, Undo } from './ui.tsx'
import { initial, type Action } from './history.ts'
import { DEFAULT, workspaceReducer, session, snapshot, unsaved, type DonorOrigin } from './Workspace.ts'
import {
  SCRYDE_DAT_CONTAINER,
  compatible,
  documentProfile,
  readDocument,
  ProfileRequiredError,
  recordCount,
  sameText,
  isTextDocument,
  isStructuredDocument,
  type EditableDocument,
} from './documents.ts'
import { displayRecordKey, indexRecords, recordChanges } from './recordComparison.ts'
import { patchStructuredRecord } from './structuredEditing.ts'
import { hasFixedStructuredRows } from './structuredProfiles.ts'
import { profileLabel, type ProfileId } from './profiles.ts'
import {
  validateStructuredRow,
  normalizeStructuredOrdinals,
  validateStructuredRows,
  sameStructured,
  type StructuredRow,
} from './structuredTable.ts'
import { validateTextRows, patchText, type TextRow } from './textTable.ts'
import { originalFiles, preferredFilename } from './catalog.ts'
import {
  changedIds,
  indexRows,
  same,
  validate,
  MAX_ROWS,
  countLabel,
  layoutLabel,
  type Language,
  type Row,
  type Translate,
} from './model.ts'
import logo from '/logo.svg'
import ruFlag from './flags/ru.svg'
import gbFlag from './flags/gb.svg'

const flags = { ru: ruFlag, en: gbFlag }

type Dialog = 'profile' | 'new' | 'export' | 'help' | 'add' | 'duplicate' | 'delete' | 'error' | 'discard'
function language(): Language {
  try {
    return localStorage.getItem('datelier-lang') === 'en' ? 'en' : 'ru'
  } catch {
    return 'ru'
  }
}
const empty = initial<Row>([])
const emptyText = initial<TextRow>([])
const emptyStructured = initial<StructuredRow>([])
export default function App() {
  const [lang, setLang] = useState<Language>(language)
  const t = useMemo<Translate>(() => (ru, en) => (lang === 'ru' ? ru : en), [lang])
  const [workspace, send] = useReducer(workspaceReducer, { active: DEFAULT, sessions: [] })
  const { active, sessions } = workspace
  const sessionNow = sessions.find((i) => i.key === active)
  const systemSession = sessionNow?.kind === 'systemmsg' ? sessionNow : undefined
  const textSession = sessionNow?.kind === 'text' ? sessionNow : undefined
  const structuredSession = sessionNow?.kind === 'structured' ? sessionNow : undefined
  const activeDoc = sessionNow?.file
  const doc = systemSession?.file
  const textDoc = textSession?.file
  const structuredDoc = structuredSession?.file
  const rows = systemSession?.history.rows ?? empty.rows
  const textRows = textSession?.history.rows ?? emptyText.rows
  const structuredRows = structuredSession?.history.rows ?? emptyStructured.rows
  const structuredId = structuredSession?.history.id ?? null
  const id = (systemSession ?? textSession)?.history.id ?? null
  const { past, future } = sessionNow?.history ?? empty
  const home = !activeDoc
  const [compare, setCompare] = useState(false),
    [mobile, setMobile] = useState(false),
    [reveal, setReveal] = useState(0)
  const [pendingImport, setPendingImport] = useState<{
    file: File
    donor: boolean
    candidates: ProfileId[]
  }>()
  const [dialog, setDialog] = useState<Dialog>(),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [pending, setPending] = useState('')
  const [localeMenu, showLocale] = useState(false)
  const languageBox = useRef<HTMLDivElement>(null)
  const localeTrigger = useRef<HTMLButtonElement>(null)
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
  const textBaseline = useMemo(() => indexRecords(textDoc?.rows ?? []), [textDoc])
  const textCurrent = useMemo(() => indexRecords(textRows), [textRows])
  const textRow = id === null ? undefined : textCurrent.get(id)
  const textModified = useMemo(
    () => recordChanges(textRows, textBaseline, sameText),
    [textRows, textBaseline],
  )
  const structuredBaseline = useMemo(() => indexRecords(structuredDoc?.rows ?? []), [structuredDoc])
  const structuredCurrent = useMemo(() => indexRecords(structuredRows), [structuredRows])
  const structuredRow = structuredId === null ? undefined : structuredCurrent.get(structuredId)
  const structuredModified = useMemo(
    () => recordChanges(structuredRows, structuredBaseline, sameStructured),
    [structuredRows, structuredBaseline],
  )
  const changes = structuredSession ? structuredModified : textSession ? textModified : modified
  const recordTotal = structuredSession
    ? structuredRows.length
    : textSession
      ? textRows.length
      : rows.length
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
  const compareSources = sessions.flatMap((item, index) =>
    item.key !== active && activeDoc && compatible(item.file, activeDoc)
      ? [
          {
            key: 'session:' + item.key,
            label: t('Открыт', 'Open') + ' · ' + item.file.name + ' (#' + (index + 1) + ')',
          },
        ]
      : [],
  )
  const compareSourceLabel =
    sessionNow?.donorOrigin === 'session'
      ? t('Снимок открытого документа', 'Open document snapshot')
      : t('Локальный файл', 'Local file')
  const dispatch = (action: Action) => send({ kind: 'edit', key: active, action })
  const dispatchText = (action: Action<TextRow>) => send({ kind: 'text-edit', key: active, action })
  const dispatchStructured = (action: Action<StructuredRow>) =>
    send({ kind: 'structured-edit', key: active, action })
  const dispatchCommon = (action: Extract<Action, { type: 'undo' | 'redo' | 'save' }>) =>
    send({ kind: 'history', key: active, action })
  const docName = activeDoc?.name ?? t('Главная', 'Home')
  const activeProfile = activeDoc ? documentProfile(activeDoc) : 'systemmsg'
  function close() {
    setDialog(undefined)
    setError('')
    setPending('')
    setPendingImport(undefined)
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
    if (textSession) dispatchText({ type: 'select', id: n })
    else dispatch({ type: 'select', id: n })
    setMobile(true)
  }
  function selectStructured(key: string) {
    dispatchStructured({ type: 'select', id: key })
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
  function load(next: EditableDocument) {
    exitMode()
    send({ kind: 'add', data: session('file-' + nextId.current++, next) })
  }
  function add(r: Row) {
    if (rows.length >= MAX_ROWS) return problem(t('Достигнут лимит записей.', 'Record limit reached.'))
    dispatch({ type: 'edit', rows: [...rows, r], id: r.id })
    showRow()
    close()
  }
  function addText(r: TextRow) {
    if (textRows.length >= MAX_ROWS) return problem(t('Достигнут лимит записей.', 'Record limit reached.'))
    dispatchText({ type: 'edit', rows: [...textRows, r], id: r.id })
    showRow()
    close()
  }
  function addStructured(r: StructuredRow) {
    if (!structuredDoc) return
    if (hasFixedStructuredRows(structuredDoc.profile)) return close()
    if (structuredRows.length >= MAX_ROWS)
      return problem(t('Достигнут лимит записей.', 'Record limit reached.'))
    try {
      validateStructuredRow(r, structuredDoc.profile, t)
    } catch (e) {
      problem((e as Error).message)
      return
    }
    if (structuredCurrent.has(r.id))
      return problem(t('Такая запись уже существует.', 'This record already exists.'))
    const next = normalizeStructuredOrdinals(structuredDoc.profile, [...structuredRows, r])
    dispatchStructured({ type: 'edit', rows: next, id: next.at(-1)!.id })
    showRow()
    close()
  }
  function updateStructured(patch: Partial<StructuredRow['values']>, separateEdit = false) {
    if (!structuredRow || !structuredDoc) return
    let next: StructuredRow
    try {
      next = patchStructuredRecord(structuredDoc.profile, structuredRow, patch, structuredCurrent, t)
    } catch (e) {
      problem((e as Error).message)
      return
    }
    if (next === structuredRow) return
    const renamed = next.id !== structuredRow.id
    dispatchStructured({
      type: 'edit',
      rows: structuredRows.map((r) => (r.id === structuredRow.id ? next : r)),
      id: next.id,
      group: separateEdit || renamed ? '' : next.id + ':' + Object.keys(patch)[0],
      time: Date.now(),
    })
    // An alias rename can leave the current filter. Reveal the new identity
    // without modifying the physical row position or unrelated records.
    if (renamed) setReveal((v) => v + 1)
  }
  function updateText(patch: Partial<Omit<TextRow, 'id'>>, separateEdit = false) {
    if (!textRow) return
    const next = {
      ...textRow,
      ...(patch.text !== undefined && patch.mode === undefined ? patchText(textRow, patch.text) : {}),
      ...patch,
    }
    if (sameText(textRow, next)) return
    dispatchText({
      type: 'edit',
      rows: textRows.map((r) => (r.id === textRow.id ? next : r)),
      id: textRow.id,
      group: separateEdit ? '' : textRow.id + ':' + Object.keys(patch)[0],
      time: Date.now(),
    })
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
    if (structuredSession) {
      if (structuredDoc && hasFixedStructuredRows(structuredDoc.profile)) return close()
      const index = structuredRows.findIndex((r) => r.id === structuredId)
      const remaining = structuredRows.filter((r) => r.id !== structuredId)
      const rest = structuredDoc ? normalizeStructuredOrdinals(structuredDoc.profile, remaining) : remaining
      dispatchStructured({
        type: 'edit',
        rows: rest,
        id: rest[Math.min(index, rest.length - 1)]?.id ?? null,
      })
    } else if (textSession) {
      const index = textRows.findIndex((r) => r.id === id)
      const rest = textRows.filter((r) => r.id !== id)
      dispatchText({ type: 'edit', rows: rest, id: rest[Math.min(index, rest.length - 1)]?.id ?? null })
    } else {
      const index = rows.findIndex((r) => r.id === id)
      const rest = rows.filter((r) => r.id !== id)
      dispatch({ type: 'edit', rows: rest, id: rest[Math.min(index, rest.length - 1)]?.id ?? null })
    }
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
  function transferText(next: TextRow[], id: number, n: number) {
    if (!textDoc) return false
    try {
      validateTextRows(next, t)
    } catch (e) {
      problem((e as Error).message)
      return false
    }
    dispatchText({ type: 'edit', rows: next, id })
    setToast(t('Перенесено: ', 'Transferred: ') + n)
    return true
  }
  function transferStructured(next: StructuredRow[], key: string, n: number) {
    if (!structuredDoc) return false
    try {
      validateStructuredRows(next, structuredDoc.profile, t)
    } catch (e) {
      problem((e as Error).message)
      return false
    }
    dispatchStructured({
      type: 'edit',
      rows: next,
      id: next.some((r) => r.id === key) ? key : (next.at(-1)?.id ?? null),
    })
    setToast(t('Перенесено: ', 'Transferred: ') + n)
    return true
  }
  function pick(asDonor = false) {
    fileMode.current = asDonor
    input.current?.click()
  }
  function assignDonor(next: EditableDocument, origin: DonorOrigin) {
    if (!activeDoc) return
    if (!compatible(activeDoc, next)) {
      const describe = (d: EditableDocument) =>
        isTextDocument(d) || isStructuredDocument(d) ? profileLabel(d.profile, t) : layoutLabel(d.layout)
      throw Error(
        t('Структуры документов различаются: ', 'Different document layouts: ') +
          describe(activeDoc) +
          ' / ' +
          describe(next),
      )
    }
    send({ kind: 'compare', key: active, donor: next, origin })
    setCompare(true)
    close()
  }
  async function readDonor(loadSource: () => Promise<EditableDocument>, origin: DonorOrigin, file?: File) {
    if (reading.current || !activeDoc) return
    const epoch = viewEpoch.current
    reading.current = true
    loading(true)
    try {
      const next = await loadSource()
      // Do not open a stale source in a different working session after navigation.
      if (epoch === viewEpoch.current) assignDonor(next, origin)
    } catch (e) {
      if (epoch === viewEpoch.current) {
        if (file && e instanceof ProfileRequiredError) requestProfile(file, true, e)
        else problem((e as Error).message)
      }
    } finally {
      reading.current = false
      loading(false)
    }
  }
  function chooseCompareSource(key: string) {
    if (!activeDoc || reading.current) return
    const item = sessions.find((s) => 'session:' + s.key === key && s.key !== active)
    if (item) {
      try {
        // A source is an immutable comparison snapshot, not another session's live editor.
        assignDonor(snapshot(item), 'session')
      } catch (e) {
        problem((e as Error).message)
      }
    }
  }
  function requestProfile(file: File, donor: boolean, issue: ProfileRequiredError) {
    setPendingImport({ file, donor, candidates: issue.candidates })
    setDialog('profile')
  }
  async function read(file: File, asDonor: boolean, profile?: ProfileId) {
    if (asDonor && activeDoc) return readDonor(() => readDocument(file, t, profile), 'local', file)
    if (reading.current) return
    reading.current = true
    loading(true)
    try {
      const next = await readDocument(file, t, profile)
      load(next)
    } catch (e) {
      if (e instanceof ProfileRequiredError) requestProfile(file, false, e)
      else problem((e as Error).message)
    } finally {
      reading.current = false
      loading(false)
    }
  }
  function setLocale(l: Language) {
    setLang(l)
    showLocale(false)
    localeTrigger.current?.focus()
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
      dispatchCommon({ type: 'undo' })
      setReveal((v) => v + 1)
    },
    redo: () => {
      dispatchCommon({ type: 'redo' })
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
      if (e.key === 'Escape' && localeMenu) {
        showLocale(false)
        localeTrigger.current?.focus()
      }
      if (document.querySelector('dialog[open]') || !(e.ctrlKey || e.metaKey)) return
      if (e.code === 'KeyK') {
        e.preventDefault()
        setMobile(false)
        if (home && !reading.current) setDialog('new')
        requestAnimationFrame(() =>
          document.getElementById(home ? 'catalog-search' : 'list-query')?.focus(),
        )
      }
      if (e.code === 'KeyP') {
        e.preventDefault()
        document.getElementById('file-toggle')?.click()
      }
      if (e.code === 'KeyS') {
        e.preventDefault()
        if (activeDoc) setDialog('export')
      }
      if (e.code === 'KeyO') {
        e.preventDefault()
        pick()
      }
      if (!activeDoc || el.matches('input:not([type=checkbox],[type=range],[type=color]),textarea')) return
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
      <header className={home && sessions.length === 0 ? 'top atStart' : 'top'}>
        <div className="brand">
          <img src={logo} alt="" />
          <span>
            DAT<b>elier</b>
          </span>
        </div>
        <i className="divider" />
        <FilePicker workspace={workspace} change={change} closeTab={closeTab} />
        {activeDoc && <Undo {...history} />}
        <div className="topActions">
          {activeDoc && (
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
            <button
              aria-label={fileLabel}
              title={fileLabel}
              className="plain openBtn"
              onClick={() => pick()}
              disabled={busy}
            >
              <FolderOpen />
              <span>{fileLabel}</span>
            </button>
            <button
              type="button"
              className="plain createBtn"
              aria-label={t('Новый документ', 'New document')}
              title={t('Создать документ', 'New document')}
              disabled={busy}
              onClick={() => setDialog('new')}
            >
              <Plus />
              <span>{t('Создать', 'Create')}</span>
            </button>
          </div>
          {activeDoc && (
            <button
              className="primary exportBtn"
              aria-label={exportLabel}
              onClick={() => setDialog('export')}
            >
              <Download />
              <span>{exportLabel}</span>
            </button>
          )}
          <i className="divider" />
          <a
            className="repoLink"
            href="https://github.com/Dushnyj/DATelier"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('Репозиторий GitHub', 'GitHub repository')}
            title={t('Репозиторий GitHub', 'GitHub repository')}
          >
            {/* GitHub Octicons mark-github-16, MIT — see public/licenses/github-octicons.txt. */}
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
              <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
            </svg>
            <span>GitHub</span>
          </a>
          <HintButton label={t('Справка', 'Help')} onClick={() => setDialog('help')}>
            <CircleHelp />
          </HintButton>
          <div
            className="lang"
            ref={languageBox}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) showLocale(false)
            }}
          >
            <button
              ref={localeTrigger}
              className="plain"
              aria-label={t('Язык', 'Language')}
              aria-expanded={localeMenu}
              aria-controls={localeMenu ? 'language-options' : undefined}
              onClick={() => showLocale(!localeMenu)}
            >
              <img src={flags[lang]} alt="" />
              {lang.toUpperCase()}
              <ChevronDown className="small" />
            </button>
            {localeMenu && (
              <div className="menu" id="language-options">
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
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void read(f, fileMode.current)
        }}
      />
      <main
        className={
          home
            ? 'workspace homeView'
            : compare
              ? 'workspace comparing'
              : mobile && (row || textRow || structuredRow)
                ? 'workspace detail'
                : 'workspace'
        }
      >
        {home ? (
          <Library pick={() => pick()} create={() => setDialog('new')} busy={busy} />
        ) : structuredSession && structuredDoc ? (
          compare ? (
            <StructuredCompare
              key={active}
              rows={structuredRows}
              base={structuredDoc}
              donor={structuredSession.donor}
              sourceChoices={compareSources}
              chooseSource={chooseCompareSource}
              busy={busy}
              sourceLabel={compareSourceLabel}
              open={() => pick(true)}
              apply={transferStructured}
            />
          ) : (
            <StructuredEditor
              key={active}
              profile={structuredDoc.profile}
              rows={structuredRows}
              id={structuredId}
              reveal={reveal}
              modified={structuredModified.ids}
              original={structuredRow ? structuredBaseline.get(structuredRow.id) : undefined}
              choose={selectStructured}
              add={() => setDialog('add')}
              update={updateStructured}
              duplicate={() => setDialog('duplicate')}
              remove={() => setDialog('delete')}
              back={() => setMobile(false)}
              reset={() => {
                const old = structuredRow && structuredBaseline.get(structuredRow.id)
                if (old) updateStructured(old.values, true)
              }}
            />
          )
        ) : textSession && textDoc ? (
          compare ? (
            <TextCompare
              key={active}
              rows={textRows}
              base={textDoc}
              donor={textSession.donor}
              sourceChoices={compareSources}
              chooseSource={chooseCompareSource}
              busy={busy}
              sourceLabel={compareSourceLabel}
              open={() => pick(true)}
              apply={transferText}
            />
          ) : (
            <TextEditor
              key={active}
              profile={textDoc.profile}
              rows={textRows}
              id={id}
              reveal={reveal}
              modified={textModified.ids}
              original={textRow ? textBaseline.get(textRow.id) : undefined}
              choose={select}
              add={() => setDialog('add')}
              update={updateText}
              duplicate={() => setDialog('duplicate')}
              remove={() => setDialog('delete')}
              back={() => setMobile(false)}
              reset={() => {
                const old = textRow && textBaseline.get(textRow.id)
                if (old) updateText(old, true)
              }}
            />
          )
        ) : (
          doc &&
          (compare ? (
            <Compare
              key={active}
              rows={rows}
              base={doc}
              donor={systemSession?.donor}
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
          ) : home ? (
            t('Библиотека: ', 'Library: ') + originalFiles.length + ' DAT'
          ) : (
            <>
              {textSession || structuredSession ? recordCount(recordTotal, t) : countLabel(recordTotal, t)}
              {changes.count > 0 && (
                <>
                  <i className="divider" />
                  {t('Изменено: ', 'Changed: ')}
                  {changes.count}
                </>
              )}
              {dirty && <i className="unsaved" />}
            </>
          )}
        </span>
        <span className="privacy">
          <i className="dot" />
          Scryde High Five <span className="statusContainer">· {SCRYDE_DAT_CONTAINER}</span>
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
      {dialog === 'profile' && pendingImport && (
        <ImportProfile
          name={pendingImport.file.name}
          candidates={pendingImport.candidates}
          preferred={activeProfile}
          close={close}
          submit={(profile) => {
            const { file, donor } = pendingImport
            close()
            void read(file, donor, profile)
          }}
        />
      )}
      {dialog === 'new' && (
        <NewFile
          close={close}
          complete={load}
          initialName={preferredFilename(activeProfile, activeDoc?.name ?? 'systemmsg-e.dat')}
        />
      )}
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'export' && sessionNow && (
        <ExportDialog
          source={
            sessionNow.kind === 'structured'
              ? { kind: 'structured', doc: sessionNow.file, rows: sessionNow.history.rows }
              : sessionNow.kind === 'text'
                ? { kind: 'text', doc: sessionNow.file, rows: sessionNow.history.rows }
                : { kind: 'systemmsg', doc: sessionNow.file, rows: sessionNow.history.rows }
          }
          baseline={baseline}
          close={close}
          done={() => {
            dispatchCommon({ type: 'save' })
            close()
            setToast(t('Файл отправлен на скачивание', 'Download started'))
          }}
        />
      )}
      {(dialog === 'add' || dialog === 'duplicate') &&
        (structuredSession && structuredDoc ? (
          <StructuredRowDialog
            profile={structuredDoc.profile}
            existing={structuredRows}
            from={dialog === 'duplicate' ? structuredRow : undefined}
            close={close}
            submit={addStructured}
          />
        ) : textSession ? (
          <TextRowDialog
            existing={textRows}
            documentName={docName}
            from={dialog === 'duplicate' ? textRow : undefined}
            close={close}
            submit={addText}
          />
        ) : (
          <RowDialog
            existing={rows}
            documentName={docName}
            from={dialog === 'duplicate' ? row : undefined}
            close={close}
            submit={add}
          />
        ))}
      {(dialog === 'delete' || dialog === 'discard') && (
        <Modal
          title={
            dialog === 'delete'
              ? (textSession || structuredSession
                  ? t('Удалить запись', 'Delete record')
                  : t('Удалить сообщение', 'Delete message')) +
                ' #' +
                (structuredSession && structuredId !== null ? displayRecordKey(structuredId) : id) +
                '?'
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
