import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStructuredRow, type StructuredRow } from '../src/structuredTable.ts'
import {
  diffStructured,
  mergeStructured,
  presentStructuredDifferences,
  structuredGroups,
} from '../src/structuredComparison.ts'

const t = (_ru: string, en: string) => en
const ascf = (text: string, mode: 'a' | 'u' = 'a', terminated = true) => ({ text, mode, terminated })
const skill = (id: number, level: number, values: StructuredRow['values']) => {
  const row = createStructuredRow('skillname', [id, level])
  return { ...row, values: { ...row.values, ...values } }
}

test('skill levels compare and transfer independently; selecting names does not replace descriptions', () => {
  const base1 = skill(42, 1, { name: ascf('Name A'), description: ascf('Base A') })
  const base2 = skill(42, 2, { name: ascf('Name B'), description: ascf('Base B') })
  const new2 = skill(42, 2, { name: ascf('Имя', 'u'), description: ascf('Описание', 'u') })
  const new3 = skill(42, 3, { name: ascf('Name C') })
  const base = [base1, base2]
  const diff = diffStructured(base, [base1, new2, new3], ['basic'], 'skillname')
  assert.deepEqual(
    diff.map((d) => d.id),
    ['42:2', '42:3'],
  )
  const merged = mergeStructured(base, diff, 'skillname')
  assert.strictEqual(merged[0], base1)
  assert.deepEqual(merged[1].values.name, new2.values.name)
  assert.deepEqual(merged[1].values.description, base2.values.description)
  assert.deepEqual(merged[2], new3)
  assert.notStrictEqual(merged[2].values, new3.values)
})

test('visualized ASCF differences show binary mode, terminal NUL and embedded NUL', () => {
  const a = skill(7, 1, { name: ascf('A\0B', 'a', false) })
  const b = skill(7, 1, { name: ascf('A\0B', 'u', true) })
  const [change] = diffStructured([a], [b], structuredGroups('skillname'), 'skillname')
  const [field] = presentStructuredDifferences(change, 'skillname', t)
  assert.equal(field.key, 'name')
  assert.match(field.base.text, /A␀B/)
  assert.match(field.base.detail ?? '', /Latin-1.*Absent/)
  assert.match(field.other.detail ?? '', /UTF-16LE.*Present/)
})

test('item set groups and raw counters are preserved atomically and detached from donor', () => {
  const base = createStructuredRow('itemname', [5])
  base.values.supercnt0 = 91
  base.values.set_ids = ['2']
  base.values.set_bonus_desc = ascf('old')
  const donor = createStructuredRow('itemname', [5])
  donor.values.supercnt0 = 7
  donor.values.set_ids = ['4,5', '8']
  donor.values.set_bonus_desc = ascf('bonus')
  donor.values.supercnt1 = 10
  donor.values.set_extra_ids = ['9']
  donor.values.description = ascf('not selected')
  const [change] = diffStructured([base], [donor], ['set'], 'itemname')
  assert.deepEqual(change.changes, ['set'])
  const result = mergeStructured([base], [change], 'itemname')[0]
  for (const k of [
    'supercnt0',
    'set_ids',
    'set_bonus_desc',
    'supercnt1',
    'set_extra_ids',
    'set_extra_desc',
  ])
    assert.deepEqual(result.values[k], donor.values[k])
  assert.deepEqual(result.values.description, base.values.description)
  assert.notStrictEqual(result.values.set_ids, donor.values.set_ids)
  const field = presentStructuredDifferences(change, 'itemname', t).find((f) => f.key === 'set_ids')!
  assert.match(field.other.text, /"4,5"/)
  assert.match(field.other.text, /"8"/)
  assert.match(field.other.detail ?? '', /2/)
})
