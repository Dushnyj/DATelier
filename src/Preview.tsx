import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Expand, Play, Square, Braces } from 'lucide-react'
import { color, tokens, type Row } from './model.ts'
import { HintButton, Modal, useT } from './ui.tsx'

const positions = [
  '',
  'start start',
  'start center',
  'start end',
  'center start',
  'center center',
  'center end',
  'end center',
  'end end',
]
type Replacements = Record<string, string>
function substitute(text: string, values: Replacements) {
  return text.replaceAll('\\n', '\n').replace(/\$[a-zA-Z]+\d+/g, (token) => values[token] || token)
}

function Scene({ row, values, play }: { row: Row; values: Replacements; play: number }) {
  const t = useT(),
    label = useRef<HTMLDivElement>(null)
  const text = substitute(row.subMessage || row.message, values)
  useLayoutEffect(() => {
    const el = label.current
    const frame = el?.parentElement
    if (!el || !frame) return
    const fit = () => {
      if (!frame.clientWidth) return
      const limit = Math.floor(Math.max(15, Math.min(32, frame.clientWidth * 0.034)))
      for (let px = limit; px >= 11; px--) {
        el.style.fontSize = px + 'px'
        if (el.scrollHeight <= frame.clientHeight * 0.8 && el.scrollWidth <= el.clientWidth) break
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [text, row.position, row.head, play])
  return (
    <div className="game">
      <div className="scene" style={{ placeItems: positions[row.position] }}>
        {!!row.position && text && play !== -1 && (
          <div
            key={play}
            ref={label}
            className={'floating' + (play > 0 ? ' playOnce' : '')}
            style={{
              color: color(row),
              opacity: row.opacity / 255,
              animationDuration: row.speed === 0 ? '0s' : row.speed === 1 ? '0.42s' : '1.1s',
            }}
          >
            {row.head === 1 && (
              <div className="star">
                <span>✦</span>
              </div>
            )}
            <span>{text}</span>
          </div>
        )}
      </div>
      <div className="bubble" style={{ color: color(row) }}>
        <span>{t('[Чат]', '[Chat]')}</span>
        <span>{substitute(row.message, values) || '—'}</span>
      </div>
    </div>
  )
}
export function Preview({ row }: { row: Row }) {
  const [large, setLarge] = useState(false),
    [play, setPlay] = useState(0),
    [vars, setVars] = useState(false),
    [values, setValues] = useState<Replacements>({}),
    t = useT()
  const keys = Array.from(new Set(tokens(row.message + ' ' + row.subMessage)))
  useEffect(() => {
    if (play <= 0) return
    const id = setTimeout(() => setPlay(-1), Math.min(2147483647, Math.max(1, row.duration) * 1000))
    return () => clearTimeout(id)
  }, [play, row.duration])
  useEffect(() => {
    setPlay(0)
  }, [row, values])
  const controls = (
    <>
      {keys.length > 0 && (
        <HintButton
          label={t('Значения переменных', 'Variable values')}
          aria-pressed={vars}
          onClick={() => setVars(!vars)}
        >
          <Braces />
        </HintButton>
      )}
      <HintButton
        label={play > 0 ? t('Остановить', 'Stop') : t('Воспроизвести', 'Replay')}
        disabled={!row.position || !(row.subMessage || row.message)}
        onClick={() => setPlay(play > 0 ? 0 : Date.now())}
      >
        {play > 0 ? <Square /> : <Play />}
      </HintButton>
    </>
  )
  const fields =
    vars && keys.length > 0 ? (
      <div className="variables">
        {keys.slice(0, 40).map((k) => (
          <label key={k}>
            <code>{k}</code>
            <input
              type="text"
              placeholder={k}
              value={values[k] ?? ''}
              maxLength={100}
              onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
    ) : null
  const scene = <Scene row={row} values={values} play={play} />
  return (
    <section className="preview">
      <header>
        <h3>{t('Предпросмотр', 'Preview')}</h3>
        {!row.position && <small>{t('Только чат', 'Chat only')}</small>}
        <div className="spacer" />
        {controls}
        <HintButton
          label={t('Развернуть предпросмотр', 'Expand preview')}
          onClick={() => {
            setLarge(true)
            setPlay(0)
          }}
        >
          <Expand />
        </HintButton>
      </header>
      {!large && (
        <>
          {fields}
          {scene}
        </>
      )}
      {large && (
        <Modal
          title={t('Предпросмотр', 'Preview') + ' · #' + row.id}
          variant="previewDialog"
          onClose={() => {
            setLarge(false)
            setPlay(0)
          }}
        >
          {scene}
          {fields}
          <div className="actions">
            <span>{row.duration + t(' сек', ' sec')}</span>
            {controls}
          </div>
        </Modal>
      )}
    </section>
  )
}
