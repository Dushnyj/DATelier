import { useEffect, useState } from 'react'
import {
  ChevronDown,
  Copy,
  RotateCcw,
  Trash2,
  Sparkle,
  ArrowLeft,
  TriangleAlert,
  ArrowDownToLine,
} from 'lucide-react'
import {
  color,
  DEFAULT_COLOR,
  rgb,
  stringPatch,
  missingTokens,
  MAX_TEXT,
  isFlame,
  same,
  type Layout,
  type Row,
  type Translate,
} from './model.ts'
import { Dropdown, Numeric, HintButton, useT } from './ui.tsx'
import { Preview } from './Preview.tsx'
import { Sound } from './Sound.tsx'
import { Advanced } from './Advanced.tsx'
import { speedOptions } from './parameterOptions.ts'

interface Props {
  row: Row
  original?: Row
  layout: Layout
  duplicate: () => void
  remove: () => void
  reset: () => void
  back: () => void
  update: (v: Partial<Row>, separateEdit?: boolean) => void
  options: string[]
  groups: number[]
  types: string[]
  clips: Map<string, File>
  addClips: (files: File[]) => void
}
type FormProps = Pick<Props, 'row' | 'update' | 'layout'>

function ColorInput({ row, update }: Pick<Props, 'row' | 'update'>) {
  const hex = color(row),
    [text, setText] = useState(hex),
    t = useT()
  useEffect(() => {
    setText(hex)
  }, [hex])
  const percent = Math.round((row.opacity * 100) / 255)
  return (
    <div className="colourPair">
      <div className="field">
        <div className="colorLabel">
          <label htmlFor="hex">{t('Цвет', 'Color')}</label>
          <button
            type="button"
            aria-label={t('Сбросить цвет', 'Reset color')}
            title={t('Сбросить цвет до ', 'Reset color to ') + DEFAULT_COLOR}
            disabled={hex === DEFAULT_COLOR && text === hex}
            onClick={() => {
              setText(DEFAULT_COLOR)
              update(rgb(DEFAULT_COLOR), true)
            }}
          >
            <RotateCcw />
            {t('Сброс', 'Reset')}
          </button>
        </div>
        <div className="colorGroup">
          <div className="colorBox">
            <span className="swatch" style={{ backgroundColor: hex }} />
            <input
              type="text"
              id="hex"
              className="hex mono"
              value={text}
              spellCheck={false}
              aria-invalid={!/^#[0-9a-f]{6}$/i.test(text)}
              onBlur={() => setText(hex)}
              onChange={(e) => {
                const val = e.target.value.toUpperCase()
                setText(val)
                if (/^#?[0-9A-F]{6}$/.test(val)) update(rgb('#' + val.slice(-6)))
              }}
              maxLength={7}
            />
            <ChevronDown />
            <input
              className="colorPicker"
              type="color"
              aria-label={t('Палитра', 'Palette')}
              value={hex}
              onChange={(e) => update(rgb(e.target.value))}
            />
          </div>
        </div>
      </div>
      <label className="field">
        {t('Непрозрачность', 'Opacity')}
        <span className="slider">
          <input
            type="range"
            min="0"
            max="255"
            style={{
              background: `linear-gradient(to right,#b692ff,#9a71fc ${percent}%,var(--line) ${percent}%)`,
            }}
            title={row.opacity + '/255'}
            value={row.opacity}
            onChange={(e) => update({ opacity: +e.target.value })}
          />
          <span className="percent" title={row.opacity + '/255'}>
            {percent}%
          </span>
        </span>
      </label>
    </div>
  )
}

const positionGrid = [1, 2, 3, 4, 5, 6, 0, 7, 8]
function positionLabels(t: Translate) {
  const ru = [
    'Выключено',
    'Верх слева',
    'Верх по центру',
    'Верх справа',
    'Середина слева',
    'Центр',
    'Середина справа',
    'Низ по центру',
    'Низ справа',
  ]
  const en = [
    'Off',
    'Top left',
    'Top center',
    'Top right',
    'Middle left',
    'Center',
    'Middle right',
    'Bottom center',
    'Bottom right',
  ]
  return ru.map((label, i) => t(label, en[i]))
}
function PositionPicker({ row, update }: Pick<Props, 'row' | 'update'>) {
  const t = useT()
  const labels = positionLabels(t)
  const title = t('Положение на экране', 'Screen position')
  return (
    <div className="field positionField">
      <span>{title}</span>
      <div className="positionGrid" role="group" aria-label={title}>
        {positionGrid.map((position) => (
          <button
            key={position}
            type="button"
            aria-label={labels[position]}
            title={labels[position]}
            aria-pressed={row.position === position}
            onClick={() => update({ position }, true)}
          >
            {position === 0 ? 'X' : position}
          </button>
        ))}
      </div>
    </div>
  )
}
function Basic({ row, update }: FormProps) {
  const t = useT()
  const [custom, setCustom] = useState(false)
  const times = [...new Set([0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 60, row.duration])].sort(
    (a, b) => a - b,
  )
  const input = (key: 'message' | 'subMessage', label: string) => (
    <label className="field">
      {label}
      <textarea
        className="messageInput"
        value={row[key]}
        rows={1}
        spellCheck={false}
        maxLength={MAX_TEXT}
        placeholder={key === 'message' ? t('Без текста', 'No text') : t('Как в чате', 'Same as chat')}
        onChange={(e) => update(stringPatch(row, key, e.target.value))}
      />
    </label>
  )
  return (
    <div className="form basic">
      {input('message', t('Сообщение в чате', 'Chat message'))}
      <div className="copyField">
        {input('subMessage', t('Сообщение на экране', 'Screen message'))}
        <HintButton
          label={t('Скопировать из чата', 'Copy from chat')}
          disabled={!row.message || row.subMessage === row.message}
          onClick={() => update(stringPatch(row, 'subMessage', row.message))}
        >
          <ArrowDownToLine />
        </HintButton>
      </div>
      <ColorInput row={row} update={update} />
      <div className="screenSettings">
        <PositionPicker row={row} update={update} />
        <div className="screenTiming">
          {custom ? (
            <div className="copyField">
              <Numeric
                label={t('Длительность, сек', 'Duration, sec')}
                value={row.duration}
                onChange={(n) => update({ duration: n })}
              />
              <HintButton
                label={t('Выбрать длительность', 'Choose duration')}
                onClick={() => setCustom(false)}
              >
                <ChevronDown />
              </HintButton>
            </div>
          ) : (
            <Dropdown
              label={t('Длительность', 'Duration')}
              value={row.duration}
              options={[
                ...times.map((n) => [n, n + t(' сек', ' sec')] as const),
                ['custom', t('Другая…', 'Custom…')],
              ]}
              onChange={(s) => (s === 'custom' ? setCustom(true) : update({ duration: +s }))}
            />
          )}
          <Dropdown
            label={t('Скорость', 'Speed')}
            value={row.speed}
            options={speedOptions(t, row.speed)}
            onChange={(s) => update({ speed: +s }, true)}
          />
        </div>
      </div>
      <button
        className="switchRow"
        role="switch"
        aria-checked={!!row.head}
        onClick={() => update({ head: row.head ? 0 : 1 })}
      >
        <Sparkle />
        {t('Маркер над сообщением', 'Message ornament')}
        <span className="toggle" />
      </button>
    </div>
  )
}
export function Inspector(props: Props) {
  const { row, original, reset, duplicate, remove, back, layout, options, clips, addClips, update } = props
  const [tab, setTab] = useState(0),
    t = useT()
  const missing = missingTokens(original, row)
  return (
    <section className="panel inspector" aria-label={t('Редактирование', 'Editing')}>
      <div className="panelHead">
        <HintButton className="back" label={t('К списку', 'Back to list')} onClick={back}>
          <ArrowLeft />
        </HintButton>
        <h2>{t('Сообщение', 'Message')}</h2>
        <span className="tag idTag">#{row.id}</span>
        <div className="spacer" />
        <HintButton
          label={t('Восстановить исходную запись', 'Restore original record')}
          disabled={!original || same(row, original)}
          onClick={reset}
        >
          <RotateCcw />
        </HintButton>
        <HintButton label={t('Дублировать', 'Duplicate')} onClick={duplicate}>
          <Copy />
        </HintButton>
        <HintButton className="dangerIcon" label={t('Удалить', 'Delete')} onClick={remove}>
          <Trash2 />
        </HintButton>
      </div>
      <div className="editorScroll" key={row.id}>
        <div className="tabs">
          {[t('Основное', 'General'), t('Звук', 'Sound'), t('Параметры', 'Parameters')].map((s, i) => (
            <button key={i} aria-pressed={i === tab} onClick={() => setTab(i)}>
              {s}
            </button>
          ))}
        </div>
        {missing.length > 0 && (
          <div className="warning">
            <TriangleAlert />
            {t('Удалены переменные: ', 'Removed variables: ')}
            {missing.join(', ')}
          </div>
        )}
        {tab === 0 ? (
          <Basic {...props} />
        ) : tab === 1 ? (
          <Sound
            id={row.itemSound}
            setId={(s) => update(stringPatch(row, 'itemSound', s))}
            numeric={isFlame(layout)}
            options={options}
            clips={clips}
            addClips={addClips}
          />
        ) : (
          <Advanced {...props} />
        )}
        {tab === 0 && <Preview row={row} />}
      </div>
    </section>
  )
}
