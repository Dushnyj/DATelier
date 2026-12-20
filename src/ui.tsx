import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import { X, ChevronDown, ChevronLeft, ChevronRight, Search, Undo2, Redo2 } from 'lucide-react'
import type { Translate } from './model.ts'

export const Locale = createContext<Translate>((ru) => ru)
export const useT = () => useContext(Locale)

export function HintButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'icon ' + className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function Modal({
  title,
  onClose,
  children,
  variant = '',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  variant?: string
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId(),
    t = useT()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={variant}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <article>
        <header className="dialogHead">
          <h2 id={id}>{title}</h2>
          <HintButton label={t('Закрыть', 'Close')} onClick={onClose}>
            <X />
          </HintButton>
        </header>
        {children}
      </article>
    </dialog>
  )
}
export function Dropdown({
  label,
  value,
  onChange,
  options,
  disabled = false,
  accessibleLabel,
}: {
  label: string
  accessibleLabel?: string
  value: string | number
  onChange: (s: string) => void
  options: (readonly [string | number, string])[]
  disabled?: boolean
}) {
  return (
    <label className="field">
      {label}
      <span className="selectBox">
        <select
          aria-label={accessibleLabel}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
}
export function Numeric({
  label,
  value,
  onChange,
  max = 4294967295,
  disabled = false,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  max?: number
  disabled?: boolean
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return (
    <label className="field">
      {label}
      <input
        type="number"
        step={1}
        min={0}
        max={max}
        value={draft}
        disabled={disabled}
        onBlur={() => setDraft(String(value))}
        onChange={(e) => {
          setDraft(e.target.value)
          if (e.target.value !== '' && e.target.validity.valid) onChange(e.target.valueAsNumber)
        }}
      />
    </label>
  )
}
export function Query({
  onSubmit,
  value,
  onChange,
  id,
}: {
  value: string
  onChange: (v: string) => void
  id: string
  onSubmit?: () => void
}) {
  const t = useT(),
    hint =
      id === 'catalog-search'
        ? t('Поиск по имени или категории', 'Search name or category')
        : t('Поиск по ID или тексту', 'Search by ID or text')
  return (
    <div className="query">
      <Search />
      <input
        autoComplete="off"
        type="text"
        aria-label={hint}
        id={id}
        value={value}
        placeholder={hint}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) onSubmit?.()
          if (e.key === 'Escape') {
            onChange('')
            e.currentTarget.blur()
          }
        }}
      />
      {value ? (
        <HintButton label={t('Сбросить поиск', 'Clear search')} onClick={() => onChange('')}>
          <X />
        </HintButton>
      ) : (
        id !== 'catalog-search' && <kbd>Ctrl K</kbd>
      )}
    </div>
  )
}
export function Pager({
  page,
  total,
  setPage,
  text,
}: {
  page: number
  total: number
  setPage: (n: number) => void
  text: string
}) {
  const t = useT()
  return (
    <div className="pager">
      <span>{text}</span>
      <HintButton
        label={t('Предыдущая страница', 'Previous page')}
        disabled={page <= 0}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft />
      </HintButton>
      <label className="pageBox">
        {page + 1} / {total}
        <select
          value={page}
          disabled={total <= 1}
          aria-label={t('Страница', 'Page')}
          onChange={(e) => setPage(+e.target.value)}
        >
          {Array.from({ length: total }, (_, i) => (
            <option key={i} value={i}>
              {i + 1} / {total}
            </option>
          ))}
        </select>
      </label>
      <HintButton
        label={t('Следующая страница', 'Next page')}
        disabled={page >= total - 1}
        onClick={() => setPage(page + 1)}
      >
        <ChevronRight />
      </HintButton>
    </div>
  )
}
export type UndoProps = { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void }
export function Undo({ canUndo, canRedo, undo, redo }: UndoProps) {
  const t = useT()
  return (
    <div className="inline undo">
      <HintButton label={t('Отменить', 'Undo') + ' (Ctrl+Z)'} disabled={!canUndo} onClick={undo}>
        <Undo2 />
      </HintButton>
      <HintButton label={t('Повторить', 'Redo') + ' (Ctrl+Y)'} disabled={!canRedo} onClick={redo}>
        <Redo2 />
      </HintButton>
    </div>
  )
}
export function AlertLine({ msg }: { msg: string }) {
  return msg ? (
    <p role="alert" className="alert">
      {msg}
    </p>
  ) : null
}
