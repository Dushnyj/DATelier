import assert from 'node:assert/strict'
import test from 'node:test'
import { encodingOptions, groupOptions, speedOptions, typeOptions } from '../src/parameterOptions.ts'
import { blank, defaultMessageMode, stringPatch, type Row } from '../src/model.ts'
import { readPlain, writePlain } from '../src/plain.ts'

const ru = (ru: string, _en: string) => ru
const en = (_ru: string, en: string) => en

test('parameter choices preserve actual and unknown group/type values without equating empty type and none', () => {
  assert.deepEqual(
    groupOptions([42, 0, 7, 42], 987).map(([v]) => v),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 42, 987],
  )
  const options = new Map(typeOptions(ru, ['custom-type', '', 'damage'], 'особый тип'))
  assert.equal(options.get(''), 'Пусто')
  for (const kind of [
    'none',
    'damage',
    'battle',
    'server',
    'popup',
    'error',
    'petition',
    'siege',
    'useitems',
    'popupwithmsg',
    'custom-type',
    'особый тип',
  ]) {
    assert.equal(options.get(kind), kind)
  }
})

test('known speed values have the legacy meanings and unknown raw values stay selectable', () => {
  assert.deepEqual(speedOptions(ru, 0), [
    [0, 'Мгновенно'],
    [1, 'Медленно'],
    [11, 'Плавно'],
  ])
  assert.deepEqual(speedOptions(en, 73, true), [
    [0, '0 (Instant)'],
    [1, '1 (Slow)'],
    [11, '11 (Smooth)'],
    [73, '73 (Unknown)'],
  ])
})

test('ASCF permits Latin-1 including extended characters and disables a for text outside that byte range', () => {
  for (const text of ['', 'ABC', 'Café ÿ']) {
    assert.deepEqual(
      encodingOptions(ru, text).map(({ value, disabled }) => [value, disabled]),
      [
        ['a', false],
        ['u', false],
      ],
    )
  }
  for (const text of ['Привет', '😀']) {
    assert.deepEqual(
      encodingOptions(ru, text).map(({ value, disabled }) => [value, disabled]),
      [
        ['a', true],
        ['u', false],
      ],
    )
  }
})

test('new messages prefer the document encoding and promote only when necessary', () => {
  const narrow: Row = { ...blank(1), message: 'Café', messageMode: 'a' }
  const wide: Row = { ...blank(2), message: 'Привет', messageMode: 'u' }
  assert.equal(defaultMessageMode([narrow], 'renamed.dat'), 'a')
  assert.equal(defaultMessageMode([wide], 'systemmsg-e.dat'), 'u')
  assert.equal(defaultMessageMode([narrow, wide], 'mixed.dat'), 'u')
  assert.equal(defaultMessageMode([], 'systemmsg-e.dat'), 'a')
  assert.equal(defaultMessageMode([], 'systemmsg-ru.dat'), 'u')
  assert.deepEqual(stringPatch(narrow, 'message', 'Café ÿ'), { message: 'Café ÿ' })
  assert.deepEqual(stringPatch(narrow, 'message', 'Проверка'), { message: 'Проверка', messageMode: 'u' })
})

test('independent ASCF modes and unknown parameters survive the SystemMsg binary round trip', () => {
  const row: Row = {
    ...blank(987),
    group: 345,
    speed: 73,
    message: 'Café ÿ',
    messageMode: 'a',
    subMessage: 'Original screen text',
    subMessageMode: 'u',
    itemSound: 'Bell',
    itemSoundMode: 'a',
    sysMsgRef: 'SystemMsg_ru.987',
    sysMsgRefMode: 'a',
    type: 'особый тип',
    typeMode: 'u',
  }
  const changed: Row = { ...row, ...stringPatch(row, 'message', 'Проверка') }
  assert.equal(changed.messageMode, 'u')
  assert.equal(changed.itemSoundMode, 'a')
  const edited: Row = { ...changed, ...stringPatch(changed, 'message', 'Latin again') }
  assert.equal(edited.messageMode, 'u')
  for (const original of [row, changed, edited]) {
    const { rows } = readPlain(writePlain([original], 'Interlude'), en, 'Interlude')
    assert.deepEqual(rows[0], original)
  }
})
