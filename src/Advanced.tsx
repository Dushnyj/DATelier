import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import {
  MAX_TEXT,
  isFlame,
  layoutLabel,
  modeKey,
  stringPatch,
  type Layout,
  type Row,
  type StringKey,
} from './model.ts'
import { encodingOptions, groupOptions, speedOptions, typeOptions } from './parameterOptions.ts'
import { Dropdown, Numeric, useT } from './ui.tsx'
import './parameters.css'

interface Props {
  row: Row
  layout: Layout
  update: (v: Partial<Row>, separateEdit?: boolean) => void
  groups: readonly number[]
  types: readonly string[]
}

// Every observed value is selectable, including values outside the known presets.
// An explicit custom choice exposes a plain input without reinterpreting a raw value.
function ParameterChoice({
  label,
  value,
  options,
  onChange,
  editor,
}: {
  label: string
  value: string | number
  options: (readonly [string | number, string])[]
  onChange: (value: string) => void
  editor: ReactNode
}) {
  const t = useT()
  const [custom, setCustom] = useState(false)
  let customValue = '$custom'
  while (options.some(([value]) => String(value) === customValue)) customValue += '_'
  return (
    <div className="parameterChoice">
      <Dropdown
        label={label}
        value={custom ? customValue : value}
        options={[...options, [customValue, t('Другое…', 'Custom…')]]}
        onChange={(value) => {
          setCustom(value === customValue)
          if (value !== customValue) onChange(value)
        }}
      />
      {custom && editor}
    </div>
  )
}

export function Advanced({ row, layout, update, groups, types }: Props) {
  const t = useT()
  const flame = isFlame(layout)
  const text = (key: StringKey, label: string) => (
    <label className="field">
      {label}
      <input
        type="text"
        maxLength={MAX_TEXT}
        spellCheck={false}
        value={row[key]}
        onChange={(e) => update(stringPatch(row, key, e.target.value))}
      />
    </label>
  )
  const fields: [StringKey, string][] = [
    ['message', t('Кодировка текста в чате', 'Chat text encoding')],
    ['subMessage', t('Кодировка текста на экране', 'Screen text encoding')],
  ]
  if (!flame) {
    fields.push(
      ['itemSound', t('Кодировка звука', 'Sound encoding')],
      ['sysMsgRef', t('Кодировка Sys Msg Ref', 'Sys Msg Ref encoding')],
    )
  }
  fields.push(['type', t('Кодировка типа сообщения', 'Message type encoding')])
  if (flame) {
    fields.push(
      ['screenParam', t('Кодировка Screen param', 'Screen param encoding')],
      ['gfxSubMessage', t('Кодировка GFX sub message', 'GFX sub message encoding')],
      ['gfxScreenParam', t('Кодировка GFX screen param', 'GFX screen param encoding')],
    )
  }
  return (
    <div className="form advanced">
      <div className="parameterGrid">
        <ParameterChoice
          label="Group"
          value={row.group}
          options={groupOptions(groups, row.group)}
          onChange={(value) => update({ group: +value }, true)}
          editor={
            <Numeric
              label={t('Значение Group', 'Group value')}
              value={row.group}
              onChange={(n) => update({ group: n })}
            />
          }
        />
        <ParameterChoice
          label={t('Тип', 'Type')}
          value={row.type}
          options={typeOptions(t, types, row.type)}
          onChange={(value) => update(stringPatch(row, 'type', value), true)}
          editor={text('type', t('Свой тип', 'Custom type'))}
        />
        {flame ? (
          <Numeric
            label={t('ID голоса', 'Voice ID')}
            value={+row.sysMsgRef}
            onChange={(n) => update({ sysMsgRef: n ? String(n) : '' })}
          />
        ) : (
          text('sysMsgRef', 'Sys Msg Ref')
        )}
        <Numeric label="UNK_0" value={row.unk0} onChange={(n) => update({ unk0: n })} />
        <Numeric label="UNK_1[1]" value={row.unk11} onChange={(n) => update({ unk11: n })} />
        <ParameterChoice
          label={t('Код скорости', 'Speed code')}
          value={row.speed}
          options={speedOptions(t, row.speed, true)}
          onChange={(value) => update({ speed: +value }, true)}
          editor={
            <Numeric
              label={t('Свой код скорости', 'Custom speed code')}
              value={row.speed}
              onChange={(n) => update({ speed: n })}
            />
          }
        />
        <Numeric
          label={t('Альфа (0–255)', 'Alpha (0–255)')}
          value={row.opacity}
          max={255}
          onChange={(n) => update({ opacity: n })}
        />
        {flame && (
          <>
            <Numeric label="UNK_2" value={row.unk2} onChange={(n) => update({ unk2: n })} />
            {text('screenParam', 'Screen param')}
            {text('gfxSubMessage', 'GFX sub message')}
            {text('gfxScreenParam', 'GFX screen param')}
          </>
        )}
      </div>
      <p className="muted parameterNote">
        {t(
          'Group и Type — отдельные параметры клиента. Если назначение служебного поля неизвестно, оставьте исходное значение.',
          'Group and Type are separate client parameters. If a service field’s meaning is unknown, keep its original value.',
        )}
      </p>
      <div className="helper encodingPanel">
        <h3>
          {t('Кодировка строк', 'Field encoding')} · {layoutLabel(layout)}
        </h3>
        <p>
          {t(
            'ASCF хранит режим отдельно для каждого поля: a — 8-битная Latin-1, u — UTF-16LE. При вводе символов вне Latin-1 автоматически выбирается u. Исходные режимы других полей не меняются.',
            'ASCF stores the encoding mode for each field: a — 8-bit Latin-1, u — UTF-16LE. Typing characters outside Latin-1 selects u automatically. The original modes of other fields are kept.',
          )}
        </p>
        <div className="parameterGrid">
          {fields.map(([key, label]) => {
            const options = encodingOptions(t, row[key])
            return (
              <label className="field" key={key}>
                {label}
                <span className="selectBox">
                  <select
                    value={row[modeKey(key)]}
                    onChange={(e) => {
                      const option = options.find(
                        (option) => option.value === e.target.value && !option.disabled,
                      )
                      if (option) update({ [modeKey(key)]: option.value }, true)
                    }}
                  >
                    {options.map(({ value, label, disabled }) => (
                      <option key={value} value={value} disabled={disabled}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </span>
              </label>
            )
          })}
        </div>
      </div>
    </div>
  )
}
