import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allSets, blank, diff, isSerializedField, rgb, sets, type Row } from '../src/model.ts'
import { comparisonLabels, presentDifferences, sideDifferenceSummary } from '../src/comparePresentation.ts'

const ru = (ru: string, _en: string) => ru
const en = (_ru: string, en: string) => en
const a: Row = {
  ...blank(1004),
  message: 'Hello',
  subMessage: 'Before',
  position: 5,
  speed: 1,
  duration: 3,
}
const b: Row = {
  ...a,
  subMessage: 'After',
  position: 3,
  speed: 11,
  duration: 7,
  ...rgb('#123456'),
  opacity: 128,
}

test('comparison renders actual grouped field differences and keeps the combined RGB color', () => {
  const [change] = diff([a], [b], allSets)
  const fields = presentDifferences(change, ru)
  assert.deepEqual(
    fields.map((f) => f.key),
    ['subMessage', 'position', 'duration', 'speed', 'color', 'opacity'],
  )
  const field = (key: string) => fields.find((item) => item.key === key)!
  assert.equal(field('speed').base.text, '1 · Медленно')
  assert.equal(field('speed').other.text, '11 · Плавно')
  assert.equal(field('position').other.text, '3 · Верх справа')
  assert.equal(field('color').other.text, '#123456')
  assert.equal(field('color').other.swatch, '#123456')
  assert.equal(field('opacity').other.text, '50% · 128/255')
  assert.equal(comparisonLabels(en).screen, 'Screen')
  const summary = sideDifferenceSummary(change, 'base', ru)
  assert.match(summary, /^Скорость: 1 · Медленно/)
  assert.match(summary, /Before/)
  assert.match(summary, /Медленно/)
  assert.doesNotMatch(summary, /Hello/)
})

test('every encoded field group is represented and whitespace-only changes become legible', () => {
  const record = blank(1)
  for (const group of allSets) {
    for (const key of sets[group]) {
      const current = record[key]
      const changed =
        typeof current === 'number'
          ? current + 1
          : key.endsWith('Mode')
            ? current === 'a'
              ? 'u'
              : 'a'
            : current + 'test'
      const [difference] = diff([record], [{ ...record, [key]: changed }], [group])
      const expected = ['colorR', 'colorG', 'colorB'].includes(key) ? 'color' : key
      const layout = isSerializedField(key, 'Interlude') ? 'Interlude' : 'TheSourceOfFlame'
      assert.deepEqual(
        presentDifferences(difference, en, layout).map((field) => field.key),
        [expected],
        key,
      )
    }
  }
  const [whitespace] = diff([{ ...record, message: 'A B' }], [{ ...record, message: 'A  B' }], ['chat'])
  const [field] = presentDifferences(whitespace, en)
  assert.equal(field.base.text, 'A·B')
  assert.equal(field.other.text, 'A··B')
})

test('preserves unknown speed and string encoding, distinguishes empty and missing records', () => {
  const [unknown] = diff([a], [{ ...a, speed: 71, subMessage: '', subMessageMode: 'u' }], ['screen'])
  const fields = presentDifferences(unknown, en)
  assert.equal(fields.find((f) => f.key === 'speed')?.other.text, '71 · Unknown')
  assert.equal(fields.find((f) => f.key === 'subMessage')?.other.state, 'empty')
  assert.match(fields.find((f) => f.key === 'subMessage')?.other.text ?? '', /Empty/)
  assert.equal(fields.find((f) => f.key === 'subMessageMode')?.other.text, 'u · UTF-16LE')

  const [added] = diff([], [blank(1004)], allSets)
  const addedFields = presentDifferences(added, en)
  assert.equal(addedFields.find((f) => f.key === 'message')?.base.state, 'missing')
  assert.equal(addedFields.find((f) => f.key === 'message')?.other.state, 'empty')
  assert.equal(addedFields.find((f) => f.key === 'message')?.base.text, 'Record absent')
})

test('missing-record details only show physically serialized fields of the chosen layout', () => {
  const [added] = diff([], [blank(1004)], allSets)
  const interlude = presentDifferences(added, en, 'Interlude')
  assert.ok(interlude.some((field) => field.key === 'itemSoundMode'))
  assert.ok(
    !interlude.some((field) =>
      [
        'screenParam',
        'screenParamMode',
        'gfxSubMessage',
        'gfxSubMessageMode',
        'gfxScreenParam',
        'gfxScreenParamMode',
        'unk2',
      ].includes(field.key),
    ),
  )
  const flame = presentDifferences(added, en, 'TheSourceOfFlame')
  assert.ok(!flame.some((field) => ['itemSoundMode', 'sysMsgRefMode'].includes(field.key)))
  assert.ok(flame.some((field) => field.key === 'unk2'))
  assert.equal(flame.find((field) => field.key === 'sysMsgRef')?.label, 'Voice ID')
  assert.equal(flame.find((field) => field.key === 'itemSound')?.other.text, '0')
  const [placeholderChange] = diff([blank(1)], [{ ...blank(1), screenParamMode: 'u' }], ['screen'])
  assert.deepEqual(presentDifferences(placeholderChange, en, 'Interlude'), [])
})
