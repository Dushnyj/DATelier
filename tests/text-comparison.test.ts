import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  diffText,
  mergeText,
  presentTextDifferences,
  textDifferenceLabel,
  textSideSummary,
} from '../src/textComparison.ts'
import type { TextRow } from '../src/textTable.ts'
import { validateTextRows } from '../src/textTable.ts'

const t = (_ru: string, en: string) => en
const row = (id: number, text: string, mode: TextRow['mode'] = 'a', terminated = true): TextRow => ({
  id,
  text,
  mode,
  terminated,
})

test('all ASCF fields transfer atomically by ID, preserving the original working order and local-only rows', () => {
  const a = row(10, 'Menu'),
    b = row(9, 'Base only'),
    same = row(5, 'Identical')
  const c = row(10, 'Меню', 'u', false),
    d = row(11, 'Source only')
  const base = [a, b, same],
    donor = [same, d, c]
  const differences = diffText(base, donor)
  assert.deepEqual(
    differences.map((x) => x.id),
    [9, 10, 11],
  )
  assert.deepEqual(
    differences.map((x) => x.changes),
    [['text'], ['text'], ['text']],
  )
  const result = mergeText(base, differences)
  assert.deepEqual(result, [c, b, same, d])
  assert.notEqual(result[0], c)
  assert.notEqual(result[3], d)
  assert.deepEqual(base, [a, b, same])
  assert.deepEqual(donor, [same, d, c])
  assert.deepEqual(
    mergeText(
      base,
      differences.filter((x) => x.id === 11),
    ),
    [a, b, same, d],
  )
  assert.deepEqual(
    diffText(result, donor).map((x) => x.id),
    [9],
  )
  validateTextRows(result, t)
})

test('encoding and NUL differences stay visible even when the displayed text matches', () => {
  const [difference] = diffText([row(10, 'Hello')], [row(10, 'Hello', 'u', false)])
  assert.equal(textDifferenceLabel(difference, t), 'Encoding · Terminator')
  assert.deepEqual(
    presentTextDifferences(difference, t, 'name').map((field) => [
      field.key,
      field.base.text,
      field.other.text,
    ]),
    [
      ['mode', 'a · Latin-1', 'u · UTF-16LE'],
      ['terminated', 'Present (NUL)', 'Absent'],
    ],
  )
  assert.equal(textSideSummary(difference, 'base', t), 'Encoding: a · Latin-1 · Terminator: Present (NUL)')
  assert.deepEqual(diffText([row(10, 'Hello')], [row(10, 'Hello')]), [])
})

test('literal ASCF text is distinct from absent records and whitespace-only differences are legible', () => {
  const [difference] = diffText([row(10, 'A B')], [row(10, 'A\tB')])
  const [field] = presentTextDifferences(difference, t, 'string')
  assert.equal(field.label, 'Text (string)')
  assert.equal(field.base.text, 'A·B')
  assert.equal(field.other.text, 'A⇥B')
  assert.ok(field.base.detail)
  const [missing] = diffText([], [row(10, '', 'a', false)])
  const missingFields = presentTextDifferences(missing, t, 'name')
  assert.deepEqual(
    missingFields.map((f) => f.key),
    ['text', 'mode', 'terminated'],
  )
  assert.equal(missingFields[0].base.state, 'missing')
  assert.equal(missingFields[0].other.state, 'empty')
})
