import { useEffect, useRef, useState } from 'react'
import { Database, ChevronDown, Check, Search, X, FileText } from 'lucide-react'

import { documentProfile } from './documents.ts'
import { profileLabel } from './profiles.ts'
import { DEFAULT, unsaved, type Workspace } from './Workspace.ts'
import { useT, HintButton } from './ui.tsx'

interface Props {
  workspace: Workspace
  change: (key: string) => void
  closeTab: (key: string) => void
}
export function FilePicker({ workspace: { sessions, active }, change, closeTab }: Props) {
  const t = useT(),
    [open, setOpen] = useState(false),
    [query, setQuery] = useState(''),
    [cursor, setCursor] = useState(0)
  const root = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null)
  const selected = sessions.find((i) => i.key === active)
  const homeLabel = t('Поддерживаемые DAT', 'Supported DAT files')
  const selectedKey = selected?.key ?? DEFAULT
  const entries = [
    ...sessions.map((s, i) => ({
      key: s.key,
      name: s.file.name,
      local: true,
      category: profileLabel(documentProfile(s.file), t),
      detail: t('Открыт', 'Open') + ' ' + (i + 1),
      dirty: unsaved(s.history),
    })),
    {
      key: DEFAULT,
      name: homeLabel,
      local: false,
      category: 'Scryde High Five',
      detail: '',
      dirty: false,
    },
  ]
  const filtered = entries.filter((e) =>
    [e.name, e.detail, e.category].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  )
  const index = Math.max(0, Math.min(cursor, filtered.length - 1))
  function hide() {
    setOpen(false)
    toggle.current?.focus()
  }
  function choose(key: string) {
    change(key)
    hide()
  }
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', outside)
    return () => window.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => {
    if (open) document.getElementById('opt-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [index, open, query])
  return (
    <div
      ref={root}
      className="filePicker"
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          hide()
        }
        if (!open) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          setCursor(Math.max(0, Math.min(index + (e.key === 'ArrowDown' ? 1 : -1), filtered.length - 1)))
        }
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && filtered[index]) {
          e.preventDefault()
          choose(filtered[index].key)
        }
      }}
    >
      <button
        className="selectFile"
        id="file-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={t('Выбрать файл', 'Select file') + ': ' + (selected?.file.name ?? homeLabel)}
        onClick={() => {
          setQuery('')
          setCursor(
            Math.max(
              0,
              entries.findIndex((e) => e.key === selectedKey),
            ),
          )
          setOpen(!open)
        }}
      >
        {selected ? <FileText /> : <Database />}
        <strong>{selected?.file.name ?? homeLabel}</strong>
        {selected && unsaved(selected.history) && <i className="unsaved" />}
        <ChevronDown />
      </button>
      {open && (
        <div className="fileMenu">
          <div className="fileSearch">
            <Search />
            <input
              type="text"
              autoFocus
              aria-label={t('Поиск файлов', 'Search files')}
              placeholder={t('Имя или категория', 'Name or category')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCursor(0)
              }}
              role="combobox"
              aria-controls="dat-list"
              aria-expanded="true"
              aria-activedescendant={filtered.length ? 'opt-' + index : undefined}
            />
            <small>{filtered.length}</small>
          </div>
          <div id="dat-list" role="listbox" aria-label={t('Файлы DAT', 'DAT files')}>
            {filtered.map((entry, i) => (
              <div
                key={entry.key}
                className={'fileOption' + (i === index ? ' focused' : '') + (entry.local ? ' local' : '')}
              >
                <button
                  id={'opt-' + i}
                  role="option"
                  aria-selected={selectedKey === entry.key}
                  aria-label={entry.name + (entry.local ? ' · ' + entry.detail : '')}
                  onClick={() => choose(entry.key)}
                >
                  {selectedKey === entry.key ? <Check /> : entry.local ? <FileText /> : <Database />}
                  <span>{entry.name}</span>
                  {entry.dirty && <i className="unsaved" />}
                  <small>{entry.detail}</small>
                </button>
                {entry.local && (
                  <HintButton
                    label={t('Закрыть ', 'Close ') + entry.name}
                    onClick={() => {
                      hide()
                      closeTab(entry.key)
                    }}
                  >
                    <X />
                  </HintButton>
                )}
              </div>
            ))}
            {!filtered.length && <p>{t('Совпадений нет', 'No results')}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
